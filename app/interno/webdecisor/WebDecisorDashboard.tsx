"use client";
import "./webdecisor.css";

import { useEffect, useState } from "react";

type Grupo = { nome: string; valor: number; vendas: number };
type Dashboard = {
  papel: "admin" | "gerente" | "atendente";
  periodo: string;
  rotulo: string;
  inicio: string;
  kpis: {
    faturamento: number; vendas: number; devolucoes: number; ticketMedio: number; percentualIdentificadas: number;
    margem?: number; margemPercentual?: number;
  };
  anterior: { faturamento: number; vendas: number; ticketMedio: number; percentualIdentificadas: number };
  mensal: Array<{ mes: string; rotulo: string; valor: number; vendas: number; percentualIdentificadas: number }>;
  topProdutos: Array<{ produto: string; valor: number; vendas: number }>;
  topProdutosQuantidade: Array<{ produto: string; quantidade: number }>;
  porDia: Grupo[];
  porPagamento: Grupo[];
  porCaixa: Grupo[];
  porConvenio: Grupo[];
  porEntregador: Grupo[];
};

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const PERCENTUAL = (v: number) => `${v.toFixed(1).replace(".", ",")}%`;
const SEM_INFORMACAO = "Não informado";

/** Variação em relação ao período anterior: ▲ ou ▼ com o percentual. Para percentuais, a diferença é em pontos. */
function Variacao({ atual, anterior, emPontos = false }: { atual: number; anterior: number; emPontos?: boolean }) {
  if (!anterior && !atual) return <small className="wd-variacao">sem base de comparação</small>;
  if (!anterior) return <small className="wd-variacao">novo neste período</small>;
  const diferenca = emPontos ? atual - anterior : ((atual - anterior) / Math.abs(anterior)) * 100;
  const sobe = diferenca >= 0;
  const texto = emPontos
    ? `${sobe ? "▲" : "▼"} ${Math.abs(diferenca).toFixed(1).replace(".", ",")} pontos`
    : `${sobe ? "▲" : "▼"} ${Math.abs(diferenca).toFixed(1).replace(".", ",")}%`;
  return <small className={`wd-variacao ${sobe ? "sobe" : "desce"}`}>{texto} vs período anterior</small>;
}

/** Lista de barras horizontais. Some quando todas as linhas são "não informado" (ex.: sem convênio). */
function Barras({ titulo, itens, formata = REAIS.format }: { titulo: string; itens: Array<{ nome: string; valor: number; vendas?: number }>; formata?: (v: number) => string }) {
  if (itens.length === 0 || itens.every((i) => i.nome === SEM_INFORMACAO)) return null;
  const informados = itens;
  const maximo = Math.max(...informados.map((i) => Math.abs(i.valor)), 1);
  return (
    <section className="wd-card wd-grafico" aria-label={titulo}>
      <h2>{titulo}</h2>
      <ul className="wd-barras">
        {informados.map((i) => (
          <li key={i.nome}>
            <span className="wd-barras-nome">{i.nome}</span>
            <span className="wd-barra" aria-hidden="true"><i style={{ width: `${Math.round((Math.abs(i.valor) / maximo) * 100)}%` }} /></span>
            <span className="wd-barras-valor">{formata(i.valor)}{i.vendas !== undefined ? ` · ${i.vendas} venda${i.vendas === 1 ? "" : "s"}` : ""}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Gráfico de colunas da evolução mensal, em SVG, com rótulos e valores acessíveis em texto. */
function Colunas({ pontos }: { pontos: Dashboard["mensal"] }) {
  const maximo = Math.max(...pontos.map((p) => Math.abs(p.valor)), 1);
  const largura = 60;
  return (
    <figure className="wd-grafico-colunas">
      <svg viewBox={`0 0 ${pontos.length * largura} 160`} role="img" aria-label="Faturamento líquido por mês nos últimos 12 meses">
        {pontos.map((p, i) => {
          const altura = Math.max(2, (Math.abs(p.valor) / maximo) * 120);
          return (
            <g key={p.mes} transform={`translate(${i * largura}, 0)`}>
              <rect x={12} y={130 - altura} width={largura - 24} height={altura} rx={6} className="wd-coluna" />
              <text x={largura / 2} y={150} textAnchor="middle" className="wd-eixo">{p.rotulo}</text>
            </g>
          );
        })}
      </svg>
      <figcaption className="wd-meta">
        {pontos.map((p) => `${p.rotulo}: ${REAIS.format(p.valor)}`).join(" · ")}
      </figcaption>
    </figure>
  );
}

export default function WebDecisorDashboard() {
  const [periodo, setPeriodo] = useState("12m");
  const [ranking, setRanking] = useState<"valor" | "quantidade">("valor");
  const [dados, setDados] = useState<Dashboard | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    const controle = new AbortController();
    setErro(null);
    fetch(`/api/interno/webdecisor/dashboard?periodo=${periodo}`, { cache: "no-store", signal: controle.signal })
      .then(async (r) => {
        const corpo = await r.json();
        if (!r.ok) throw new Error(corpo.error || `Erro ${r.status}`);
        return corpo as Dashboard;
      })
      .then(setDados)
      .catch((e: Error) => { if (e.name !== "AbortError") setErro(e.message); });
    return () => controle.abort();
  }, [periodo]);

  if (erro) return <p role="alert" className="wd-erro">{erro}</p>;
  if (!dados) return <p role="status" className="wd-meta">Carregando indicadores…</p>;

  const k = dados.kpis;
  return (
    <section aria-label="Dashboard" className="wd-dashboard">
      <div className="wd-periodo-botoes" role="group" aria-label="Período do dashboard">
        {[["1m", "Mês atual"], ["3m", "3 meses"], ["6m", "6 meses"], ["12m", "12 meses"]].map(([valor, nome]) => (
          <button key={valor} type="button" className="wd-chip" aria-pressed={periodo === valor} onClick={() => setPeriodo(valor)}>{nome}</button>
        ))}
      </div>
      <p className="wd-meta">Período: {dados.rotulo.toLowerCase()}, desde {new Date(dados.inicio).toLocaleDateString("pt-BR")}.</p>

      <div className="wd-cards" aria-label="Indicadores principais">
        <div className="wd-card"><span>Faturamento líquido</span><strong>{REAIS.format(k.faturamento)}</strong><Variacao atual={k.faturamento} anterior={dados.anterior.faturamento} /></div>
        <div className="wd-card"><span>Vendas</span><strong>{k.vendas.toLocaleString("pt-BR")}</strong><Variacao atual={k.vendas} anterior={dados.anterior.vendas} /></div>
        <div className="wd-card"><span>Ticket médio</span><strong>{REAIS.format(k.ticketMedio)}</strong><Variacao atual={k.ticketMedio} anterior={dados.anterior.ticketMedio} /></div>
        <div className="wd-card"><span>Devoluções</span><strong>{k.devolucoes.toLocaleString("pt-BR")}</strong></div>
        <div className="wd-card"><span>Vendas com cliente identificado</span><strong>{PERCENTUAL(k.percentualIdentificadas)}</strong><Variacao atual={k.percentualIdentificadas} anterior={dados.anterior.percentualIdentificadas} emPontos /></div>
        {k.margem !== undefined && <div className="wd-card"><span>Margem bruta</span><strong>{REAIS.format(k.margem)}</strong></div>}
        {k.margemPercentual !== undefined && <div className="wd-card"><span>Margem %</span><strong>{PERCENTUAL(k.margemPercentual)}</strong></div>}
      </div>

      <section className="wd-card wd-grafico" aria-label="Evolução mensal">
        <h2>Faturamento por mês (últimos 12 meses)</h2>
        <Colunas pontos={dados.mensal} />
      </section>

      <section className="wd-card wd-grafico" aria-label="Percentual de vendas identificadas por mês">
        <h2>Vendas com cliente identificado, por mês</h2>
        <ul className="wd-barras">
          {dados.mensal.map((m) => (
            <li key={m.mes}>
              <span className="wd-barras-nome">{m.rotulo}</span>
              <span className="wd-barra" aria-hidden="true"><i style={{ width: `${Math.min(100, Math.round(m.percentualIdentificadas))}%` }} /></span>
              <span className="wd-barras-valor">{PERCENTUAL(m.percentualIdentificadas)}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="wd-grade-graficos">
        <section className="wd-card wd-grafico" aria-label="Top 10 produtos">
          <div className="wd-periodo-botoes" role="group" aria-label="Ordenar ranking">
            <button type="button" className="wd-chip" aria-pressed={ranking === "valor"} onClick={() => setRanking("valor")}>Por valor</button>
            <button type="button" className="wd-chip" aria-pressed={ranking === "quantidade"} onClick={() => setRanking("quantidade")}>Por quantidade</button>
          </div>
          {ranking === "valor"
            ? <Barras titulo="Top 10 produtos por valor" itens={dados.topProdutos.map((p) => ({ nome: p.produto, valor: p.valor, vendas: p.vendas }))} />
            : <Barras titulo="Top 10 produtos por quantidade" itens={dados.topProdutosQuantidade.map((p) => ({ nome: p.produto, valor: p.quantidade }))} formata={(v) => v.toLocaleString("pt-BR")} />}
        </section>
        <Barras titulo="Vendas por dia da semana" itens={dados.porDia} />
        <Barras titulo="Forma de pagamento" itens={dados.porPagamento} />
        <Barras titulo="Vendas por caixa" itens={dados.porCaixa} />
        <Barras titulo="Convênio" itens={dados.porConvenio} />
        <Barras titulo="Entregador" itens={dados.porEntregador} />
      </div>
    </section>
  );
}
