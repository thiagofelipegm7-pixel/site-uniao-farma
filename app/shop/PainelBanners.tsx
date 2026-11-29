"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent as EventoMouse, type PointerEvent as EventoPonteiro } from "react";
import { preload } from "react-dom";
import { IconSetaDireita, IconVoltar } from "../reserva/ReservaIcons";
import { destinoBanner, type BannerPainel } from "./painel-banners";
import "./painel-banners.css";

function Arte({ banner, priority = false }: { banner: BannerPainel; priority?: boolean }) {
  if (!banner.imagem) return <span className="painel-vazio" role="img" aria-label={banner.alt} />;
  const webp = banner.imagem.replace(/\.jpe?g$/i, ".webp");
  return (
    <picture>
      {webp !== banner.imagem ? <source type="image/webp" srcSet={webp} /> : null}
      {banner.imagemCelular ? <source media="(max-width: 767px)" srcSet={banner.imagemCelular} /> : null}
      <img
        src={banner.imagem}
        alt={banner.alt || banner.rotulo || "Oferta da União Farma"}
        decoding="async"
        draggable={false}
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "low"}
      />
    </picture>
  );
}

/** Tempo entre trocas automáticas (igual ao carrossel principal da Pague Menos). */
const INTERVALO_MS = 5000;

/**
 * Painel de banners: dois banners lado a lado no computador (um no celular), faixa que rola de lado e trava em cada banner (scroll-snap), com a animação do carrossel da Pague Menos:
 * troca sozinha a cada 5 s, para enquanto o mouse ou o foco está em cima ou a aba está escondida, volta ao primeiro sem corte
 * (clones dos primeiros banners fecham a volta) e o ponto ativo vira uma pílula. Sem movimento automático para quem pede menos movimento.
 * `titulo` cria o h1 da página (só a home usa). Funciona com toque, mouse, teclado e leitor de tela.
 */
export default function PainelBanners({ titulo, fonte, aoEnviar, inicial }: { titulo?: string; /** Banners já montados no servidor (a arte vai no HTML, a página não "pula" e o primeiro banner carrega mais rápido). */ inicial?: BannerPainel[]; /** Lista pronta (prévia no painel interno): usada no lugar da busca dos banners publicados. */ fonte?: BannerPainel[]; /** Modo de edição do painel interno: tocar no banner escolhe um arquivo para enviar ou trocar a arte dele. */ aoEnviar?: (banner: BannerPainel, arquivo: File) => void }) {
  const faixa = useRef<HTMLUListElement>(null);
  // O banner é o maior elemento da home (LCP): começa a baixar a lista de banners já no HTML, sem esperar o JavaScript subir.
  if (!fonte && inicial === undefined) preload("/api/banners-publico", { as: "fetch", crossOrigin: "anonymous" });
  if (!fonte && inicial?.[0]?.imagem && !inicial[0].imagem.startsWith("data:")) {
    preload(inicial[0].imagem.replace(/\.jpe?g$/i, ".webp"), { as: "image", fetchPriority: "high" });
  }
  const [atual, setAtual] = useState(0);
  const [custom, setCustom] = useState<BannerPainel[] | null>(inicial && inicial.length ? inicial : null);
  // No site, o carrossel só existe quando há arte enviada: sem arte não aparece nenhum espaço em branco.
  const [carregado, setCarregado] = useState(inicial !== undefined);
  // Se da última vez havia banners, reserva o espaço enquanto busca (a página não "pula" quando a arte chega).
  const [reservar, setReservar] = useState(inicial === undefined && !fonte);
  useEffect(() => {
    if (fonte || inicial !== undefined) return; // com `inicial` o servidor já mandou a arte
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lê a preferência guardada neste aparelho (só existe no navegador)
      setReservar(window.localStorage.getItem("uf_banners") !== "0");
    } catch {
      // sem armazenamento: só não reserva o espaço
    }
    // Sem `cache: "no-store"`: a rota já manda `max-age=60` e assim usa a lista que o preload do HTML já baixou.
    fetch("/api/banners-publico")
      .then((r) => r.json())
      .then((d: { banners?: { id: string; url: string; slug?: string | null; busca?: string | null }[] }) => {
        const lista = (d.banners ?? [])
          .filter((b) => b.id.startsWith("hero-"))
          .sort((a, b) => (Number(a.id.replace("hero-", "")) || 0) - (Number(b.id.replace("hero-", "")) || 0))
          .map((b) => {
            // Clicar no banner leva para a busca do produto dele (ou para o produto escolhido no painel).
            const destino = destinoBanner(b);
            return { id: b.id, imagem: b.url, alt: destino.rotulo || "Oferta da União Farma", href: destino.href, rotulo: destino.rotulo };
          });
        if (lista.length) setCustom(lista);
        try {
          window.localStorage.setItem("uf_banners", lista.length ? "1" : "0");
        } catch {
          // sem armazenamento
        }
      })
      .catch(() => {})
      .finally(() => setCarregado(true));
  }, [fonte]);
  const publico = !fonte;
  const lista = fonte ?? custom ?? [];
  const pausado = useRef(false);
  const toque = useRef<{ x: number; y: number; rolagem: number } | null>(null);
  const parou = useRef<ReturnType<typeof setTimeout> | null>(null);
  const n = lista.length;
  const loop = n > 1;
  /** Alguma arte própria de celular (2 : 1)? Sem ela, a caixa do celular segue a arte larga (949 : 239) e não sobra faixa cinza. */
  const temArteCelular = lista.some((b) => b.imagemCelular);

  /** Largura de um passo (um banner mais o espaço entre eles). No computador cabem dois banners; no celular, um. */
  const passo = useCallback((el: HTMLElement) => {
    const a = el.children[0] as HTMLElement | undefined;
    const b = el.children[1] as HTMLElement | undefined;
    return a && b ? b.offsetLeft - a.offsetLeft : el.clientWidth;
  }, []);

  const sincronizar = useCallback(() => {
    const el = faixa.current;
    if (!el || el.clientWidth === 0) return;
    const p = passo(el);
    const bruto = Math.round(el.scrollLeft / p);
    setAtual(bruto >= n ? bruto - n : Math.max(0, bruto));
    // Chegou no clone do primeiro: quando a rolagem assenta, volta ao primeiro de verdade sem ninguém notar.
    if (parou.current) clearTimeout(parou.current);
    parou.current = setTimeout(() => {
      const p = passo(el);
      if (el.scrollLeft >= (n - 0.5) * p && n > 0) {
        el.style.scrollSnapType = "none";
        el.scrollLeft = el.scrollLeft - n * p;
        el.style.scrollSnapType = "";
      }
    }, 120);
  }, [n, passo]);

  useEffect(() => {
    const el = faixa.current;
    if (!el) return;
    el.addEventListener("scroll", sincronizar, { passive: true });
    window.addEventListener("resize", sincronizar);
    return () => {
      el.removeEventListener("scroll", sincronizar);
      window.removeEventListener("resize", sincronizar);
      if (parou.current) clearTimeout(parou.current);
    };
  }, [sincronizar]);

  const ir = useCallback(
    (indice: number) => {
      const el = faixa.current;
      if (!el) return;
      const reduzir = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      let alvo = indice;
      if (alvo < 0) {
        if (!loop) return;
        // Voltar do primeiro: pula (sem animar) para o clone do primeiro, no fim, e desliza para o último.
        el.style.scrollSnapType = "none";
        el.scrollLeft = n * passo(el);
        el.style.scrollSnapType = "";
        alvo = n - 1;
      }
      alvo = Math.min(loop ? n : n - 1, alvo);
      el.scrollTo({ left: alvo * passo(el), behavior: reduzir ? "auto" : "smooth" });
    },
    [loop, n, passo],
  );

  // Troca automática. Só roda com mais de um banner, sem pedido de menos movimento, com a aba visível e sem mouse/foco em cima.
  const atualRef = useRef(0);
  useEffect(() => {
    atualRef.current = atual;
  }, [atual]);
  useEffect(() => {
    if (!loop || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => {
      if (pausado.current || document.hidden) return;
      ir(atualRef.current + 1);
    }, INTERVALO_MS);
    return () => window.clearInterval(id);
  }, [loop, ir]);

  if (n === 0) {
    // Sem arte no site: nada de faixa vazia. O título da página (só a home) continua para leitores de tela.
    if (publico && !carregado && reservar) {
      return (
        <>
          {titulo ? <h1 className="sr-only">{titulo}</h1> : null}
          <section className="painel" aria-hidden="true"><div className="painel-arte painel-arte--reserva" /><div style={{ height: "3rem" }} /></section>
        </>
      );
    }
    return titulo ? <h1 className="sr-only">{titulo}</h1> : null;
  }

  const pausar = () => {
    pausado.current = true;
  };
  // Arrastar a faixa (dedo ou mouse) não pode abrir o banner: se a faixa rolou ou o ponteiro andou, o clique é ignorado.
  const aoApertar = (e: EventoPonteiro) => {
    const el = faixa.current;
    toque.current = { x: e.clientX, y: e.clientY, rolagem: el ? el.scrollLeft : 0 };
  };
  const aoClicar = (e: EventoMouse) => {
    const inicio = toque.current;
    toque.current = null;
    if (!inicio) return;
    const el = faixa.current;
    const andou = Math.abs(e.clientX - inicio.x) > 8 || Math.abs(e.clientY - inicio.y) > 8;
    const rolou = el ? Math.abs(el.scrollLeft - inicio.rolagem) > 8 : false;
    if (andou || rolou) e.preventDefault();
  };
  const retomar = () => {
    pausado.current = false;
  };

  return (
    <section
      className={temArteCelular ? "painel painel--arte-celular" : "painel"}
      aria-roledescription="carrossel"
      aria-label="Destaques"
      onMouseEnter={pausar}
      onMouseLeave={retomar}
      onFocus={pausar}
      onBlur={retomar}
      onTouchStart={pausar}
      onTouchEnd={retomar}
    >
      {titulo ? <h1 className="sr-only">{titulo}</h1> : null}
      <div className="painel-moldura">
        <ul className="painel-faixa" ref={faixa} tabIndex={0} aria-label="Banners em destaque" aria-live="off">
          {lista.map((banner, i) => (
            <li className="painel-slide" key={banner.id} aria-roledescription="slide" aria-label={`${i + 1} de ${n}`}>
              {banner.href && !aoEnviar ? (
                <a
                  className={`painel-arte${banner.imagem ? " painel-arte--img" : ""}`}
                  href={banner.href}
                  aria-label={banner.rotulo}
                  draggable={false}
                  onPointerDown={aoApertar}
                  onClick={aoClicar}
                >
                  <Arte banner={banner} priority={i === 0} />
                </a>
              ) : (
                <div className={`painel-arte${banner.imagem ? " painel-arte--img" : ""}`}>
                  <Arte banner={banner} priority={i === 0} />
                  {aoEnviar ? (
                    <label className={`painel-editar${banner.imagem ? "" : " painel-editar--vazio"}`}>
                      <input type="file" accept="image/*" aria-label={`${banner.imagem ? "Trocar" : "Enviar"} a arte do banner ${i + 1} de ${n}`} onChange={(e) => { const f = e.target.files?.[0]; if (f) aoEnviar(banner, f); e.target.value = ""; }} />
                      <span className="painel-editar-num">Banner {i + 1} de {n}</span>
                      <span className="painel-editar-dica">{banner.imagem ? "Trocar arte" : "Enviar arte"}</span>
                    </label>
                  ) : null}
                </div>
              )}
            </li>
          ))}
          {loop
            ? lista.slice(0, Math.min(n, 6)).map((banner) => (
                <li className="painel-slide" key={`clone-${banner.id}`} aria-hidden="true" inert>
                  <div className={`painel-arte${banner.imagem ? " painel-arte--img" : ""}`}>
                    <Arte banner={banner} />
                  </div>
                </li>
              ))
            : null}
        </ul>
        <button type="button" className="painel-seta painel-seta-esq" aria-label="Banner anterior" disabled={!loop} onClick={() => ir(atual - 1)}>
          <IconVoltar size={20} />
        </button>
        <button type="button" className="painel-seta painel-seta-dir" aria-label="Próximo banner" disabled={!loop} onClick={() => ir(atual + 1)}>
          <IconSetaDireita size={20} />
        </button>
      </div>
      <div className="painel-pontos" role="group" aria-label="Escolher banner">
        {lista.map((banner, i) => (
          <button
            type="button"
            key={banner.id}
            className={i === atual ? "is-ativo" : undefined}
            aria-label={`Ir para o banner ${i + 1}`}
            aria-current={i === atual ? "true" : undefined}
            onClick={() => ir(i)}
          />
        ))}
      </div>
    </section>
  );
}
