"use client";

import { useState } from "react";
import type { ProdutoAtendente } from "./atendente-nucleo";
import { TEXTO_CONSENTIMENTO_AVISE } from "./atendente-aviso-dados";

export default function AtendenteAviseMe({ produto }: { produto: ProdutoAtendente }) {
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [consentido, setConsentido] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [ok, setOk] = useState(false);
  const [erro, setErro] = useState("");

  if (produto.disponivel) return null;
  if (ok) {
    return <p className="atendente-avise-ok" role="status">Pronto. A equipe avisa no seu WhatsApp quando este produto chegar. O site não envia a mensagem sozinho.</p>;
  }
  if (!aberto) {
    return (
      <button type="button" className="atendente-avise-abrir" onClick={() => setAberto(true)}>
        Avise-me quando chegar
      </button>
    );
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    setEnviando(true);
    try {
      const r = await fetch("/api/atendente/avise", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slug: produto.slug, nome, whatsapp, consentido }),
      });
      const dados = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string } | null;
      if (r.status === 429) setErro("Muitos pedidos em pouco tempo. Tente de novo daqui a alguns minutos.");
      else if (dados?.erro === "sem_tabela" || dados?.erro === "indisponivel") setErro("Ainda não conseguimos registrar o aviso. Fale com a loja no WhatsApp.");
      else if (dados?.erro === "medicamento") setErro("Para medicamento, fale com o farmacêutico no WhatsApp.");
      else if (dados?.erro === "whatsapp") setErro("Confira o WhatsApp com DDD, só números do Brasil.");
      else if (dados?.erro === "consentimento") setErro("Para guardar seu WhatsApp, é preciso marcar o consentimento.");
      else if (dados?.erro === "nome") setErro("Escreva seu nome.");
      else if (!r.ok || !dados?.ok) setErro("Não consegui registrar agora. Tente de novo ou fale com a loja no WhatsApp.");
      else setOk(true);
    } catch {
      setErro("Não consegui registrar agora. Tente de novo ou fale com a loja no WhatsApp.");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form className="atendente-avise-form" onSubmit={(e) => void enviar(e)}>
      <p className="atendente-avise-titulo">Avise-me quando chegar</p>
      <label>
        Seu nome
        <input name="nome" autoComplete="name" required maxLength={80} value={nome} disabled={enviando} onChange={(e) => setNome(e.target.value)} />
      </label>
      <label>
        WhatsApp com DDD
        <input name="whatsapp" type="tel" autoComplete="tel" inputMode="tel" required value={whatsapp} disabled={enviando} placeholder="(31) 99999-9999" onChange={(e) => setWhatsapp(e.target.value)} />
      </label>
      <label className="atendente-avise-consentimento">
        <input type="checkbox" checked={consentido} disabled={enviando} onChange={(e) => setConsentido(e.target.checked)} required />
        <span>{TEXTO_CONSENTIMENTO_AVISE}</span>
      </label>
      {erro ? <p className="atendente-erro" role="alert">{erro}</p> : null}
      <div className="atendente-cesta-acoes">
        <button type="submit" className="atendente-por-cesta" disabled={enviando || !consentido}>
          {enviando ? "Enviando…" : "Quero o aviso"}
        </button>
        <button type="button" className="atendente-ver-cesta" disabled={enviando} onClick={() => setAberto(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
