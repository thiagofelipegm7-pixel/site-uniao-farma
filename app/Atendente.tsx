"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { ProdutoAtendente, WhatsAppAtendente } from "./atendente-nucleo";
import { itemCestaDoAtendente } from "./atendente-cesta";
import AtendenteAviseMe from "./AtendenteAviseMe";
import BotaoVoz from "./shop/BotaoVoz";
import { trackEvent } from "./analytics";
import { registrarEtapa } from "./funil";
import { abrirReserva } from "./reserva/abrir-reserva";
import { adicionar, atualizarReserva } from "./reserva/reserva-store";
import { mostrarToast } from "./shop/ToastAdicionado";
import { ErroImagem, prepararImagem } from "./receita-foto/imagem";
import "./atendente.css";

type MensagemTela = {
  papel: "usuario" | "assistente";
  texto: string;
  fotoPreview?: string;
  produtos?: ProdutoAtendente[];
  whatsapp?: WhatsAppAtendente;
};

const CHAVE = "uf_atendente_historico";
const MAX_HISTORICO = 20;
const CPF_RE = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/;

const BOAS_VINDAS: MensagemTela = {
  papel: "assistente",
  texto: "Olá! Sou o atendente do site da União Farma. Posso ajudar com produtos do catálogo (preço e disponibilidade), horários, endereços e entrega. Também identifico a embalagem se você mandar uma foto. Para medicamento, sintoma ou tratamento, falo com o farmacêutico no WhatsApp. Não indico remédios.",
};

function ehCpf(texto: string): boolean {
  const m = texto.match(CPF_RE);
  return Boolean(m && m[0].replace(/\D/g, "").length === 11);
}

function semFoto(m: MensagemTela): MensagemTela {
  if (!m.fotoPreview) return m;
  const { fotoPreview: _omit, ...resto } = m;
  return resto;
}

function lerHistorico(): MensagemTela[] {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return [];
    const dados = JSON.parse(bruto) as { mensagens?: MensagemTela[] };
    if (!Array.isArray(dados.mensagens)) return [];
    return dados.mensagens
      .filter((m) => m && (m.papel === "usuario" || m.papel === "assistente") && typeof m.texto === "string" && !ehCpf(m.texto))
      .map(semFoto)
      .slice(-MAX_HISTORICO);
  } catch {
    return [];
  }
}

function gravarHistorico(mensagens: MensagemTela[]) {
  try {
    const limpas = mensagens.filter((m) => !ehCpf(m.texto)).map(semFoto).slice(-MAX_HISTORICO);
    localStorage.setItem(CHAVE, JSON.stringify({ mensagens: limpas }));
  } catch {
    // armazenamento cheio ou bloqueado: segue sem histórico
  }
}

function ehProdutoCard(p: unknown): p is ProdutoAtendente {
  if (!p || typeof p !== "object") return false;
  const item = p as ProdutoAtendente;
  return (
    typeof item.nome === "string" &&
    typeof item.precoFmt === "string" &&
    typeof item.url === "string" &&
    typeof item.slug === "string" &&
    typeof item.precoCentavos === "number"
  );
}

function lerProdutos(bruto: unknown): ProdutoAtendente[] {
  if (!Array.isArray(bruto)) return [];
  return bruto.filter(ehProdutoCard).map((p) => ({
    ...p,
    complementos: Array.isArray(p.complementos) ? p.complementos.filter(ehProdutoCard) : undefined,
  }));
}

function CartaoProduto({ produto, compacto = false }: { produto: ProdutoAtendente; compacto?: boolean }) {
  const [naCesta, setNaCesta] = useState(false);
  const verRef = useRef<HTMLButtonElement>(null);
  const item = itemCestaDoAtendente(produto);
  const complementos = !compacto && naCesta ? (produto.complementos ?? []).slice(0, 2) : [];

  function porNaCesta() {
    if (!item) return;
    atualizarReserva((s) => adicionar(s, item, 1));
    trackEvent("reserva_add", { unit: item.unitId, source: "atendente" });
    registrarEtapa("add");
    mostrarToast(`${item.nome} adicionado à cesta`);
    setNaCesta(true);
  }

  return (
    <li>
      <a href={produto.url} className="atendente-produto-link">
        {produto.foto ? <img className="atendente-produto-foto" src={produto.foto} alt="" width={48} height={48} /> : null}
        <span>
          <strong>{produto.nome}</strong>
          <span>
            {produto.precoFmt}
            {produto.disponivel ? "" : " · indisponível no momento"}
          </span>
        </span>
      </a>
      {item ? (
        <div className="atendente-cesta-acoes">
          <button
            type="button"
            className="atendente-por-cesta"
            onClick={porNaCesta}
            disabled={naCesta}
            aria-label={naCesta ? `${produto.nome} adicionado à cesta` : `Pôr ${produto.nome} na cesta`}
          >
            {naCesta ? "Adicionado" : "Pôr na cesta"}
          </button>
          {naCesta ? (
            <button type="button" className="atendente-ver-cesta" ref={verRef} onClick={() => abrirReserva(verRef.current)}>
              Ver cesta
            </button>
          ) : null}
        </div>
      ) : !produto.disponivel && !compacto ? (
        <AtendenteAviseMe produto={produto} />
      ) : null}
      {complementos.length > 0 ? (
        <div className="atendente-complementos">
          <p>Que tal levar também?</p>
          <ul>
            {complementos.map((c) => (
              <CartaoProduto key={c.slug} produto={c} compacto />
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

export default function Atendente() {
  const pathname = usePathname() || "/";
  const tituloId = useId();
  const [aberto, setAberto] = useState(false);
  const [mensagens, setMensagens] = useState<MensagemTela[]>([BOAS_VINDAS]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [status, setStatus] = useState("");
  const [erro, setErro] = useState("");
  const listaRef = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLTextAreaElement>(null);
  const fotoRef = useRef<HTMLInputElement>(null);

  const oculto = pathname.startsWith("/interno") || pathname.startsWith("/reserva");

  useEffect(() => {
    document.body.classList.toggle("atendente-aberto", aberto && !oculto);
    return () => document.body.classList.remove("atendente-aberto");
  }, [aberto, oculto]);

  useEffect(() => {
    if (!aberto) return;
    listaRef.current?.scrollTo({ top: listaRef.current.scrollHeight });
    campoRef.current?.focus();
  }, [aberto, mensagens, enviando]);

  const aplicarResposta = useCallback((historico: MensagemTela[], dados: { texto?: unknown; produtos?: unknown; whatsapp?: unknown }) => {
    if (typeof dados.texto !== "string" || !dados.texto.trim()) throw new Error("vazia");
    const produtos = lerProdutos(dados.produtos);
    const w = dados.whatsapp as WhatsAppAtendente | undefined;
    const whatsapp =
      w && typeof w.rotulo === "string" && typeof w.href === "string" && w.href.startsWith("https://wa.me/")
        ? { rotulo: w.rotulo, href: w.href }
        : undefined;
    const proximo = [...historico, { papel: "assistente" as const, texto: dados.texto, produtos, whatsapp }].slice(-MAX_HISTORICO);
    setMensagens(proximo);
    gravarHistorico(proximo);
  }, []);

  const enviar = useCallback(async () => {
    const fala = texto.replace(/\s+/g, " ").trim();
    if (!fala || enviando) return;
    if (ehCpf(fala)) {
      setTexto("");
      const aviso: MensagemTela = {
        papel: "assistente",
        texto: "Por privacidade, não recebo CPF nem dado de saúde por aqui. Se precisar, fale com a loja no WhatsApp.",
      };
      setMensagens((antes) => {
        const proximo = [...antes, aviso].slice(-MAX_HISTORICO);
        gravarHistorico(proximo);
        return proximo;
      });
      return;
    }
    const usuario: MensagemTela = { papel: "usuario", texto: fala };
    const historico = [...mensagens, usuario].slice(-MAX_HISTORICO);
    setMensagens(historico);
    setTexto("");
    setErro("");
    setStatus("Consultando o catálogo…");
    setEnviando(true);
    try {
      const corpo = {
        mensagens: historico
          .filter((m) => !ehCpf(m.texto))
          .slice(-8)
          .map((m) => ({ papel: m.papel, texto: m.texto.slice(0, 400) })),
      };
      const r = await fetch("/api/atendente", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(corpo),
      });
      if (!r.ok) throw new Error("falha");
      aplicarResposta(historico, (await r.json()) as { texto?: unknown; produtos?: unknown; whatsapp?: unknown });
    } catch {
      setErro("Não consegui responder agora. Tente de novo em instantes.");
      setMensagens(historico);
    } finally {
      setEnviando(false);
      setStatus("");
    }
  }, [texto, enviando, mensagens, aplicarResposta]);

  const enviarFoto = useCallback(
    async (arquivo: File) => {
      if (enviando) return;
      setErro("");
      setEnviando(true);
      setStatus("Preparando a foto…");
      try {
        const blob = await prepararImagem(arquivo);
        // data: URL: a política de segurança do site não aceita blob: nas imagens.
        const previa = await new Promise<string>((ok, falha) => {
          const leitor = new FileReader();
          leitor.onload = () => ok(String(leitor.result));
          leitor.onerror = () => falha(new Error("falha"));
          leitor.readAsDataURL(blob);
        });
        const usuario: MensagemTela = { papel: "usuario", texto: "Foto da embalagem.", fotoPreview: previa };
        const historico = [...mensagens, usuario].slice(-MAX_HISTORICO);
        setMensagens(historico);
        gravarHistorico(historico);
        setStatus("Identificando a embalagem…");
        const r = await fetch("/api/atendente/foto", {
          method: "POST",
          headers: { "content-type": blob.type || "image/jpeg" },
          body: blob,
        });
        if (r.status === 429) throw new Error("limite");
        if (r.status === 413) throw new Error("grande");
        if (r.status === 415) throw new Error("formato");
        if (!r.ok) throw new Error("falha");
        aplicarResposta(historico, (await r.json()) as { texto?: unknown; produtos?: unknown; whatsapp?: unknown });
      } catch (e) {
        if (e instanceof ErroImagem && e.motivo === "grande") setErro("Essa foto está grande demais. Tente outra, mais próxima da embalagem.");
        else if (e instanceof ErroImagem && e.motivo === "formato") setErro("Envie uma foto da embalagem (JPEG, PNG ou WebP).");
        else if (e instanceof Error && e.message === "limite") setErro("Muitas fotos em pouco tempo. Tente de novo daqui a alguns minutos.");
        else if (e instanceof Error && e.message === "grande") setErro("Essa foto está grande demais. Tente outra, mais próxima da embalagem.");
        else if (e instanceof Error && e.message === "formato") setErro("Envie uma foto da embalagem (JPEG, PNG ou WebP).");
        else setErro("Não consegui identificar a embalagem agora. Tente de novo em instantes.");
      } finally {
        setEnviando(false);
        setStatus("");
        if (fotoRef.current) fotoRef.current.value = "";
      }
    },
    [enviando, mensagens, aplicarResposta],
  );

  if (oculto) return null;

  return (
    <aside className="atendente" aria-label="Atendente do site">
      {aberto ? (
        <div className="atendente-painel" role="dialog" aria-modal="true" aria-labelledby={tituloId}>
          <header className="atendente-topo">
            <div>
              <h2 id={tituloId}>Atendente União Farma</h2>
              <p>Não substitui o farmacêutico. Não indica medicamentos.</p>
            </div>
            <button type="button" className="atendente-fechar" onClick={() => setAberto(false)} aria-label="Fechar atendente">
              Fechar
            </button>
          </header>
          <div className="atendente-lista" ref={listaRef} aria-live="polite">
            {mensagens.map((m, i) => (
              <div key={`${m.papel}-${i}`} className={`atendente-msg is-${m.papel}`}>
                <p>{m.texto}</p>
                {m.fotoPreview ? <img className="atendente-foto-previa" src={m.fotoPreview} alt="Foto da embalagem enviada" /> : null}
                {m.produtos && m.produtos.length > 0 ? (
                  <ul className="atendente-produtos">
                    {m.produtos.map((p) => (
                      <CartaoProduto key={p.slug} produto={p} />
                    ))}
                  </ul>
                ) : null}
                {m.whatsapp ? (
                  <a className="atendente-whatsapp" href={m.whatsapp.href} target="_blank" rel="noreferrer">
                    {m.whatsapp.rotulo}
                  </a>
                ) : null}
              </div>
            ))}
            {enviando && status ? <p className="atendente-status">{status}</p> : null}
            {erro ? <p className="atendente-erro" role="alert">{erro}</p> : null}
          </div>
          <form
            className="atendente-form"
            onSubmit={(e) => {
              e.preventDefault();
              void enviar();
            }}
          >
            <label className="atendente-campo-rotulo" htmlFor="atendente-campo">
              Sua mensagem
            </label>
            <input
              ref={fotoRef}
              id="atendente-foto"
              className="atendente-foto-input"
              type="file"
              accept="image/*"
              capture="environment"
              disabled={enviando}
              aria-label="Enviar foto da embalagem"
              onChange={(e) => {
                const arquivo = e.target.files?.[0];
                if (arquivo) void enviarFoto(arquivo);
              }}
            />
            <button
              type="button"
              className="atendente-foto-botao"
              disabled={enviando}
              aria-label="Enviar foto da embalagem"
              onClick={() => fotoRef.current?.click()}
            >
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true">
                <rect x="3" y="6" width="16" height="12" rx="2" stroke="currentColor" strokeWidth="2" />
                <circle cx="11" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
                <path d="M8 6 9.2 3.8h3.6L14 6" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              </svg>
            </button>
            <div className="atendente-voz">
              <BotaoVoz
                contexto="atendente"
                onTexto={(fala) => {
                  setTexto((antes) => (antes ? `${antes.trim()} ${fala}`.trim() : fala).slice(0, 400));
                  campoRef.current?.focus();
                }}
              />
            </div>
            <textarea
              id="atendente-campo"
              ref={campoRef}
              className="atendente-campo"
              rows={2}
              maxLength={400}
              value={texto}
              disabled={enviando}
              placeholder="Ex.: horário da loja, protetor solar, ou uma foto da embalagem"
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void enviar();
                }
                if (e.key === "Escape") setAberto(false);
              }}
            />
            <button type="submit" className="atendente-enviar" disabled={enviando || !texto.trim()}>
              Enviar
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          className="atendente-fab"
          aria-expanded={false}
          aria-label="Abrir atendente do site"
          onClick={() => {
            const salvas = lerHistorico();
            if (salvas.length) setMensagens(salvas);
            setAberto(true);
          }}
        >
          <span className="atendente-fab-icone" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 28 28" fill="none">
              <path d="M6 8.5c0-2 1.7-3.5 3.8-3.5h8.4c2.1 0 3.8 1.5 3.8 3.5v7c0 2-1.7 3.5-3.8 3.5H13l-4.2 3.2c-.6.5-1.5 0-1.5-.8V19c-1.6-.6-2.3-2-2.3-3.5v-7Z" stroke="currentColor" strokeWidth="2" />
              <circle cx="11" cy="12" r="1.2" fill="currentColor" />
              <circle cx="14" cy="12" r="1.2" fill="currentColor" />
              <circle cx="17" cy="12" r="1.2" fill="currentColor" />
            </svg>
          </span>
          <span className="atendente-fab-texto">Atendente</span>
        </button>
      )}
    </aside>
  );
}
