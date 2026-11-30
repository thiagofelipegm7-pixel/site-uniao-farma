"use client";

import { useEffect, useState } from "react";
import { classificarSla } from "../expedicao";
import AvisoEstoquePainel from "../interno/AvisoEstoquePainel";
import { usarLojaPainel } from "../interno/usarLojaPainel";
import { WHATSAPP_SLA, buildWhatsAppUrl } from "../site-config";
import "../metrics-polish.css";

const ENTREGAS_ENCERRADAS = new Set(["COMPLETED", "CANCELED", "REJECTED", "EXPIRED", "delivered", "canceled", "returned"]);

type Alertas = {
  pc: { online: boolean; texto: string } | null;
  estoque: { esgotado: number; acabando: number; baixo: number } | null;
  fila: number | null;
  erros: number | null;
  separacao: { abertos: number; atrasados: number; prontos: number } | null;
  entregasAtivas: number | null;
  conversao: { recompra: number; cestas: number } | null;
};

async function ler<T>(url: string): Promise<T | null> {
  try {
    const r = await fetch(url, { cache: "no-store" });
    if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
      window.location.assign("/interno/entrar?next=%2Finterno");
      return null;
    }
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Tela inicial da equipe: atendimento, separação, correções de catálogo e alertas. */
export default function PainelInicio() {
  const { unit, temEstoque, pronta } = usarLojaPainel();
  const [busca, setBusca] = useState("");
  const [a, setA] = useState<Alertas>({
    pc: null,
    estoque: null,
    fila: null,
    erros: null,
    separacao: null,
    entregasAtivas: null,
    conversao: null,
  });
  const whatsappLoja = buildWhatsAppUrl(unit, `Oi, União Farma ${unit.legalLabel}! Vim pelo painel interno.`, {
    campaign: "painel_interno",
    content: `${unit.id}_atender`,
  });

  useEffect(() => {
    if (!pronta) return;
    if (!temEstoque) {
      setA({ pc: null, estoque: null, fila: null, erros: null, separacao: null, entregasAtivas: null, conversao: null });
      return;
    }
    let vivo = true;
    void (async () => {
      // Sem estoque integrado, não buscamos nem mostramos números de outra loja.
      const [est, cat, rev, err, pv, ent, rec, ces] = await Promise.all([
        ler<{ ok: boolean; pc?: { idadeHoras: number | null; parado: boolean }; totais?: { esgotado: number; acabando: number; baixo: number } }>("/api/interno/estoque"),
        ler<{ pc?: { online: boolean; idadeBatimentoHoras: number | null } | null }>("/api/interno/catalogo"),
        ler<{ itens?: unknown[] }>("/api/interno/revisao"),
        ler<{ erros?: { dia: string; n: number }[] }>("/api/interno/erros"),
        ler<{ ok?: boolean; preVendas?: Array<{ status: string; criadoEm: string; logistica?: { etapa?: string } }> }>("/api/interno/pre-vendas"),
        ler<{ ok?: boolean; entregas?: Array<{ status: string }> }>("/api/interno/entregas"),
        ler<{ ok?: boolean; pendentes?: unknown[] }>("/api/interno/recompra"),
        ler<{ ok?: boolean; pendentes?: unknown[] }>("/api/interno/cestas-esquecidas"),
      ]);
      if (!vivo) return;
      const idade = est?.pc?.idadeHoras ?? cat?.pc?.idadeBatimentoHoras ?? null;
      const parado = est?.pc?.parado ?? (cat?.pc ? !cat.pc.online : null);
      const hoje = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
      const agoraMs = Date.now();
      const abertosPv = (pv?.preVendas ?? []).filter(
        (p) => p.status !== "cancelada" && p.logistica?.etapa !== "entregue" && p.logistica?.etapa !== "retirado",
      );
      const atrasadosPv = abertosPv.filter((p) => classificarSla(p.criadoEm, agoraMs).nivel === "atrasado").length;
      const prontosPv = abertosPv.filter((p) => p.logistica?.etapa === "pronto").length;
      const entregasAtivas = Array.isArray(ent?.entregas)
        ? ent.entregas.filter((e) => !ENTREGAS_ENCERRADAS.has(e.status)).length
        : null;
      setA({
        pc: parado === null && idade === null ? null : { online: parado === false, texto: idade === null ? "sem informação" : idade < 1 ? `última conversa há ${Math.max(1, Math.round(idade * 60))} min` : `última conversa há ${String(Math.round(idade * 10) / 10).replace(".", ",")} h` },
        estoque: est?.totais ?? null,
        fila: Array.isArray(rev?.itens) ? rev.itens.length : null,
        erros: err?.erros ? err.erros.filter((e) => e.dia === hoje).reduce((s, e) => s + e.n, 0) : null,
        separacao: pv?.ok ? { abertos: abertosPv.length, atrasados: atrasadosPv, prontos: prontosPv } : null,
        entregasAtivas,
        conversao: rec?.ok || ces?.ok ? { recompra: rec?.pendentes?.length ?? 0, cestas: ces?.pendentes?.length ?? 0 } : null,
      });
    })();
    return () => {
      vivo = false;
    };
  }, [temEstoque, pronta]);

  function procurar(e: React.FormEvent) {
    e.preventDefault();
    const q = busca.trim();
    window.location.assign(q ? `/interno/fotos?q=${encodeURIComponent(q)}` : "/interno/fotos");
  }

  const pcClasse = a.pc === null ? "pi-neutro" : a.pc.online ? "pi-ok" : "pi-alerta";
  return (
    <section className="painel-inicio">
      <h1>Área interna</h1>
      <p className="pi-lead">Atender, separar, corrigir e acompanhar a operação.</p>

      <div className="pi-grade">
        <article className="pi-cartao" aria-labelledby="pi-corrigir">
          <h2 id="pi-corrigir">Corrigir um produto</h2>
          {!pronta ? (
            <div className="pi-loja-pendente" aria-busy="true">
              <span className="visually-hidden">Carregando a loja escolhida</span>
            </div>
          ) : temEstoque ? (
            <>
              <p>Ache pelo nome ou pelo código de barras e troque o nome, a foto ou tire a foto errada.</p>
              <form onSubmit={procurar} className="pi-busca" role="search">
                <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou código de barras" aria-label="Buscar produto para corrigir" />
                <button type="submit" className="pi-acao">Achar</button>
              </form>
            </>
          ) : (
            <AvisoEstoquePainel />
          )}
        </article>

        <article className="pi-cartao" aria-labelledby="pi-atender">
          <h2 id="pi-atender">Atender um pedido</h2>
          {!pronta ? (
            <div className="pi-loja-pendente" aria-busy="true">
              <span className="visually-hidden">Carregando a loja escolhida</span>
            </div>
          ) : (
            <>
              <p>O pedido chega pronto na conversa do WhatsApp da {unit.legalLabel}. Responda {WHATSAPP_SLA}, confirme preço e estoque com o cliente e separe o item na hora.</p>
              <a className="pi-acao" href={whatsappLoja} target="_blank" rel="noreferrer">Abrir o WhatsApp da {unit.legalLabel}</a>
            </>
          )}
        </article>

        <article className="pi-cartao" aria-labelledby="pi-separar">
          <h2 id="pi-separar">Separar um pedido</h2>
          <p>Confira os itens, imprima a etiqueta da sacola e acompanhe pedidos até a entrega ou retirada.</p>
          <a className="pi-acao" href="/interno/vendas?aba=separacao">Abrir a fila de separação</a>
        </article>

        <article className="pi-cartao pi-largo" aria-labelledby="pi-alertas">
          <h2 id="pi-alertas">Alertas</h2>
          {!pronta ? (
            <div className="pi-loja-pendente" aria-busy="true">
              <span className="visually-hidden">Carregando a loja escolhida</span>
            </div>
          ) : temEstoque ? (
          <ul className="pi-alertas">
            <li className={pcClasse}>
              <strong>PC da loja</strong>
              <span>{a.pc === null ? "carregando…" : `${a.pc.online ? "enviando o estoque" : "PARADO"}: ${a.pc.texto}`}</span>
              <a href="/interno/catalogo">Ver sincronização</a>
            </li>
            <li className={a.estoque === null ? "pi-neutro" : a.estoque.esgotado + a.estoque.acabando > 0 ? "pi-alerta" : "pi-ok"}>
              <strong>Estoque</strong>
              <span>{a.estoque === null ? "carregando…" : `${a.estoque.esgotado} acabaram · ${a.estoque.acabando} vão acabar · ${a.estoque.baixo} com estoque baixo`}</span>
              <a href="/interno/estoque">Ver alertas</a>
            </li>
            <li className={a.fila === null ? "pi-neutro" : a.fila > 0 ? "pi-alerta" : "pi-ok"}>
              <strong>Fila de revisão</strong>
              <span>{a.fila === null ? "carregando…" : a.fila === 0 ? "nada esperando" : `${a.fila} ${a.fila === 1 ? "produto espera" : "produtos esperam"} uma conferência`}</span>
              <a href="/interno/revisao">Abrir a fila</a>
            </li>
            <li className={a.erros === null ? "pi-neutro" : a.erros > 0 ? "pi-alerta" : "pi-ok"}>
              <strong>Erros no celular dos clientes</strong>
              <span>{a.erros === null ? "carregando…" : a.erros === 0 ? "nenhum hoje" : `${a.erros} hoje`}</span>
              <a href="/interno/erros">Ver erros</a>
            </li>
            <li className={a.separacao === null ? "pi-neutro" : a.separacao.atrasados > 0 ? "pi-alerta" : "pi-ok"}>
              <strong>Fila de separação</strong>
              <span>
                {a.separacao === null
                  ? "carregando…"
                  : `${a.separacao.abertos} em aberto · ${a.separacao.prontos} prontos${a.separacao.atrasados > 0 ? ` · ${a.separacao.atrasados} atrasados (+45m)` : ""}`}
              </span>
              <a href="/interno/vendas?aba=separacao">Abrir separação</a>
            </li>
            <li className={a.entregasAtivas === null ? "pi-neutro" : a.entregasAtivas > 0 ? "pi-alerta" : "pi-ok"}>
              <strong>Entregas em andamento</strong>
              <span>{a.entregasAtivas === null ? "carregando…" : a.entregasAtivas === 0 ? "nenhuma ativa" : `${a.entregasAtivas} em rota ou aguardando`}</span>
              <a href="/interno/entregas">Abrir entregas</a>
            </li>
            <li className={a.conversao === null ? "pi-neutro" : a.conversao.recompra + a.conversao.cestas > 0 ? "pi-alerta" : "pi-ok"}>
              <strong>Recompra e cestas</strong>
              <span>
                {a.conversao === null
                  ? "carregando…"
                  : `${a.conversao.recompra} recompras · ${a.conversao.cestas} cestas esquecidas`}
              </span>
              <a href="/interno/vendas?aba=recompra">Abrir conversão</a>
            </li>
          </ul>
          ) : (
            <AvisoEstoquePainel />
          )}
        </article>
      </div>
      <p className="pi-lead"><a href="/interno/atendente">Atendente do site: avisos de chegada e o que as pessoas perguntam</a></p>
    </section>
  );
}
