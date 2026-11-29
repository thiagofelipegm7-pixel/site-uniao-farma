"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { ProdutoAtendente, WhatsAppAtendente } from "./atendente-nucleo";
import "./atendente.css";

type MensagemTela = {
  papel: "usuario" | "assistente";
  texto: string;
  produtos?: ProdutoAtendente[];
  whatsapp?: WhatsAppAtendente;
};

const CHAVE = "uf_atendente_historico";
const MAX_HISTORICO = 20;
const CPF_RE = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/;

const BOAS_VINDAS: MensagemTela = {
  papel: "assistente",
  texto: "Olá! Sou o atendente do site da União Farma. Posso ajudar com produtos do catálogo (preço e disponibilidade), horários, endereços e entrega. Para medicamento, sintoma ou tratamento, falo com o farmacêutico no WhatsApp. Não indico remédios.",
};

function ehCpf(texto: string): boolean {
  const m = texto.match(CPF_RE);
  return Boolean(m && m[0].replace(/\D/g, "").length === 11);
}

function lerHistorico(): MensagemTela[] {
  try {
    const bruto = localStorage.getItem(CHAVE);
    if (!bruto) return [];
    const dados = JSON.parse(bruto) as { mensagens?: MensagemTela[] };
    if (!Array.isArray(dados.mensagens)) return [];
    return dados.mensagens
      .filter((m) => m && (m.papel === "usuario" || m.papel === "assistente") && typeof m.texto === "string" && !ehCpf(m.texto))
      .slice(-MAX_HISTORICO);
  } catch {
    return [];
  }
}

function gravarHistorico(mensagens: MensagemTela[]) {
  try {
    const limpas = mensagens.filter((m) => !ehCpf(m.texto)).slice(-MAX_HISTORICO);
    localStorage.setItem(CHAVE, JSON.stringify({ mensagens: limpas }));
  } catch {
    // armazenamento cheio ou bloqueado: segue sem histórico
  }
}

export default function Atendente() {
  const pathname = usePathname() || "/";
  const tituloId = useId();
  const [aberto, setAberto] = useState(false);
  const [mensagens, setMensagens] = useState<MensagemTela[]>([BOAS_VINDAS]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const listaRef = useRef<HTMLDivElement>(null);
  const campoRef = useRef<HTMLTextAreaElement>(null);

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
      const dados = (await r.json()) as { texto?: unknown; produtos?: unknown; whatsapp?: unknown };
      if (typeof dados.texto !== "string" || !dados.texto.trim()) throw new Error("vazia");
      const produtos = Array.isArray(dados.produtos)
        ? dados.produtos.filter(
            (p): p is ProdutoAtendente =>
              Boolean(p) &&
              typeof p === "object" &&
              typeof (p as ProdutoAtendente).nome === "string" &&
              typeof (p as ProdutoAtendente).precoFmt === "string" &&
              typeof (p as ProdutoAtendente).url === "string",
          )
        : [];
      const w = dados.whatsapp as WhatsAppAtendente | undefined;
      const whatsapp =
        w && typeof w.rotulo === "string" && typeof w.href === "string" && w.href.startsWith("https://wa.me/")
          ? { rotulo: w.rotulo, href: w.href }
          : undefined;
      const proximo = [...historico, { papel: "assistente" as const, texto: dados.texto, produtos, whatsapp }].slice(-MAX_HISTORICO);
      setMensagens(proximo);
      gravarHistorico(proximo);
    } catch {
      setErro("Não consegui responder agora. Tente de novo em instantes.");
      setMensagens(historico);
    } finally {
      setEnviando(false);
    }
  }, [texto, enviando, mensagens]);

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
                {m.produtos && m.produtos.length > 0 ? (
                  <ul className="atendente-produtos">
                    {m.produtos.map((p) => (
                      <li key={p.slug}>
                        <a href={p.url}>
                          <strong>{p.nome}</strong>
                          <span>
                            {p.precoFmt}
                            {p.disponivel ? "" : " · indisponível no momento"}
                          </span>
                        </a>
                      </li>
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
            {enviando ? <p className="atendente-status">Consultando o catálogo…</p> : null}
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
            <textarea
              id="atendente-campo"
              ref={campoRef}
              className="atendente-campo"
              rows={2}
              maxLength={400}
              value={texto}
              disabled={enviando}
              placeholder="Ex.: horário da loja, protetor solar, entrega no bairro"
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
