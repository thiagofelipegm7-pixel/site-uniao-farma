"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { LOJAS_PAINEL, rotuloCurtoLojaPainel, rotuloLojaPainel } from "./loja-painel";
import { usarLojaPainel } from "./usarLojaPainel";
import "./seletor-loja-painel.css";

/** Troca a loja do painel. O chip fica no bloco do logo, na linha do subtítulo, no lugar da antiga etiqueta. */
export default function SeletorLojaPainel() {
  const caminho = (usePathname() || "").replace(/\/$/, "") || "/";
  const { loja, escolher, pronta } = usarLojaPainel();
  const [aberto, setAberto] = useState(false);
  const [posicaoMenu, setPosicaoMenu] = useState<{ top: number; left: number } | null>(null);
  const raiz = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const completo = rotuloLojaPainel(loja);
  const curto = rotuloCurtoLojaPainel(loja);

  function itensDoMenu() {
    return [...(raiz.current?.querySelectorAll<HTMLButtonElement>("[data-loja-painel]") ?? [])];
  }

  function focarItem(indice: number) {
    const itens = itensDoMenu();
    if (!itens.length) return;
    const i = (indice + itens.length) % itens.length;
    itens[i]?.focus();
  }

  function atualizarPosicaoMenu() {
    const el = chip.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const recolhida = Boolean(el.closest(".nav-interna--recolhida")) && window.matchMedia("(min-width: 861px)").matches;
    setPosicaoMenu(recolhida ? { top: r.top, left: r.right + 8 } : { top: r.bottom + 6, left: Math.max(8, r.left) });
  }

  useLayoutEffect(() => {
    if (!aberto) {
      setPosicaoMenu(null);
      return;
    }
    atualizarPosicaoMenu();
    window.addEventListener("resize", atualizarPosicaoMenu);
    window.addEventListener("scroll", atualizarPosicaoMenu, true);
    return () => {
      window.removeEventListener("resize", atualizarPosicaoMenu);
      window.removeEventListener("scroll", atualizarPosicaoMenu, true);
    };
  }, [aberto, loja]);

  useEffect(() => {
    if (!aberto || !posicaoMenu) return;
    const ativo = document.activeElement;
    if (ativo !== chip.current && raiz.current?.contains(ativo)) {
      // já está no menu; não rouba o foco numa atualização de posição
    } else {
      const atual = raiz.current?.querySelector<HTMLButtonElement>(`[data-loja-painel="${loja}"]`) ?? itensDoMenu()[0];
      atual?.focus();
    }

    function fecharFora(evento: MouseEvent) {
      if (raiz.current && !raiz.current.contains(evento.target as Node)) setAberto(false);
    }
    function fecharTecla(evento: KeyboardEvent) {
      if (evento.key === "Escape") {
        evento.preventDefault();
        setAberto(false);
        chip.current?.focus();
      }
    }
    document.addEventListener("mousedown", fecharFora);
    document.addEventListener("keydown", fecharTecla);
    return () => {
      document.removeEventListener("mousedown", fecharFora);
      document.removeEventListener("keydown", fecharTecla);
    };
  }, [aberto, loja, posicaoMenu]);

  if (caminho.startsWith("/interno/entrar")) return null;

  return (
    <div
      ref={raiz}
      className={`seletor-loja-painel${aberto ? " seletor-loja-painel--aberto" : ""}`}
      data-loja-painel-atual={pronta ? loja : ""}
      data-loja-painel-pronta={pronta ? "sim" : "nao"}
    >
      <button
        ref={chip}
        type="button"
        className="seletor-loja-painel-chip"
        aria-label={pronta ? `Trocar loja: ${completo}` : "Carregando a loja do painel"}
        title={pronta ? completo : undefined}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={menuId}
        aria-busy={!pronta}
        onClick={() => setAberto((v) => !v)}
      >
        <span className="seletor-loja-painel-nome">{pronta ? curto : "\u00a0"}</span>
        <span className="seletor-loja-painel-inicial" aria-hidden="true">
          {pronta ? curto.charAt(0) : ""}
        </span>
        <svg className="seletor-loja-painel-seta" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path d="M2.5 4.5 L6 8 L9.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {aberto && posicaoMenu ? (
        <div
          className="seletor-loja-painel-menu"
          role="menu"
          id={menuId}
          aria-label="Lojas do painel"
          style={posicaoMenu ? { top: posicaoMenu.top, left: posicaoMenu.left } : undefined}
          onKeyDown={(evento) => {
            const itens = itensDoMenu();
            const atual = itens.indexOf(document.activeElement as HTMLButtonElement);
            if (evento.key === "ArrowDown") {
              evento.preventDefault();
              focarItem(atual + 1);
            } else if (evento.key === "ArrowUp") {
              evento.preventDefault();
              focarItem(atual - 1);
            } else if (evento.key === "Home") {
              evento.preventDefault();
              focarItem(0);
            } else if (evento.key === "End") {
              evento.preventDefault();
              focarItem(itens.length - 1);
            } else if (evento.key === "Tab") {
              setAberto(false);
            }
          }}
        >
          {LOJAS_PAINEL.map((id) => {
            const nome = rotuloLojaPainel(id);
            const ativa = id === loja;
            return (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={ativa}
                className={ativa ? "is-ativa" : undefined}
                title={nome}
                aria-label={nome}
                data-loja-painel={id}
                onClick={() => {
                  escolher(id);
                  setAberto(false);
                  chip.current?.focus();
                }}
              >
                <span>{nome}</span>
                {ativa ? (
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                    <path d="M3.2 8.3 L6.4 11.4 L12.8 4.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
