import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";

/**
 * Dados internos do WebDecisor (clientes, vendas dos últimos 12 meses, SNGPC).
 * Protegido pelo middleware de /api/interno (login da equipe). O token de leitura fica só no servidor.
 * Cache de 5 minutos na memória do servidor para não baixar o pacote a cada tela aberta.
 */

const WORKER = (process.env.WEBDECISOR_WORKER_URL || "https://dmaster-catalogo.thiagofelipegm7.workers.dev").replace(/\/$/, "");
const CACHE_MS = 5 * 60 * 1000;

type Pacote = {
  loja: string;
  geradoEm: string | null;
  recebidoEm: string;
  clientes: Array<Record<string, unknown>>;
  vendas: Array<Record<string, unknown>>;
  sngpc: Array<Record<string, unknown>>;
  produtos?: Array<Record<string, unknown>>;
  compras?: Array<Record<string, unknown>>;
  fornecedores?: Array<Record<string, unknown>>;
  vendedores?: Array<Record<string, unknown>>;
  lojas?: Array<Record<string, unknown>>;
  codigos?: Array<Record<string, unknown>>;
};

const globalCache = globalThis as unknown as { __ufWdInterno?: { savedAt: number; pacote: Pacote } };

/** Mesmo padrão das rotas internas do catálogo: binding do Worker ou variável de ambiente. */
function segredo(nome: string): string {
  try {
    const v = (env as unknown as Record<string, string | undefined>)[nome];
    if (v) return v.trim();
  } catch {
    // sem binding
  }
  return process.env[nome]?.trim() || "";
}

async function lerPacote(): Promise<{ pacote: Pacote } | { erro: string; status: number }> {
  const cache = globalCache.__ufWdInterno;
  if (cache && Date.now() - cache.savedAt < CACHE_MS) return { pacote: cache.pacote };

  const token = segredo("CATALOGO_READ_TOKEN");
  if (!token) return { erro: "CATALOGO_READ_TOKEN não configurado no site", status: 503 };

  try {
    const resposta = await fetch(`${WORKER}/webdecisor/interno?loja=itacolomi`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (resposta.status === 404) return { erro: "Ainda não chegou nenhum envio do PC da loja", status: 404 };
    if (!resposta.ok) return { erro: `Worker respondeu ${resposta.status}`, status: 502 };
    const pacote = (await resposta.json()) as Pacote;
    globalCache.__ufWdInterno = { savedAt: Date.now(), pacote };
    return { pacote };
  } catch {
    return { erro: "Não foi possível falar com o Worker agora", status: 502 };
  }
}

export async function GET() {
  const r = await lerPacote();
  if ("erro" in r) return NextResponse.json({ error: r.erro }, { status: r.status });
  const { pacote } = r;
  // Devolução (D) desconta da venda (V): o valor líquido do período é venda menos devolução.
  const sinal = (v: Record<string, unknown>) => (v.VendaOuDevolucao === "D" ? -1 : 1);
  const totalVendas = pacote.vendas.reduce((soma, v) => soma + sinal(v) * Number(v.ValorLiquido ?? 0), 0);
  const identificadas = pacote.vendas.filter((v) => Number(v.ClienteID ?? 0) > 0).length;
  // Consumidor final (código 0) entra como cliente padrão, para os relatórios não tratarem como vazio.
  const consumidorFinal = { ClienteID: 0, Nome: "Consumidor final", CPFMascarado: null, Cidade: null, Estado: null, Telefone: null, Email: null, Ativo: 1 };
  const clientesComPadrao = pacote.clientes.some((c) => Number(c.ClienteID) === 0) ? pacote.clientes : [consumidorFinal, ...pacote.clientes];

  // Totais por período (mês atual, 3, 6 e 12 meses) e série mensal dos últimos 12 meses, sobre todas as vendas do envio.
  const hoje = new Date();
  const dataDaVenda = (v: Record<string, unknown>) => String(v.Data ?? "").slice(0, 10);
  const inicioDe = (meses: number) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - meses, hoje.getDate());
    return d.toISOString().slice(0, 10);
  };
  const totais = (linhas: Array<Record<string, unknown>>) => {
    let valor = 0, cmv = 0, qtde = 0, devolucoes = 0, vendas = 0;
    for (const v of linhas) {
      const s = sinal(v);
      valor += s * Number(v.ValorLiquido ?? 0);
      cmv += s * Number(v.CMV ?? v.ValorCusto ?? 0);
      qtde += s * Number(v.Qtde ?? 0);
      if (s === 1) vendas += 1; else devolucoes += 1;
    }
    return { vendas, devolucoes, valorLiquido: valor, cmv, margem: valor - cmv, quantidade: qtde };
  };
  const periodos = [
    { id: "mes", nome: "Mês atual", inicio: `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-01` },
    { id: "3m", nome: "Últimos 3 meses", inicio: inicioDe(3) },
    { id: "6m", nome: "Últimos 6 meses", inicio: inicioDe(6) },
    { id: "12m", nome: "Últimos 12 meses", inicio: inicioDe(12) },
  ].map((p) => ({ ...p, ...totais(pacote.vendas.filter((v) => dataDaVenda(v) >= p.inicio)) }));

  const meses: Array<{ mes: string; rotulo: string }> = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    meses.push({ mes: chave, rotulo: d.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }) });
  }
  const mensal = meses.map((m) => ({ ...m, ...totais(pacote.vendas.filter((v) => dataDaVenda(v).slice(0, 7) === m.mes)) }));

  return NextResponse.json({
    periodos,
    mensal,
    loja: pacote.loja,
    geradoEm: pacote.geradoEm,
    recebidoEm: pacote.recebidoEm,
    resumo: {
      clientes: pacote.clientes.length,
      clientesAtivos: pacote.clientes.filter((c) => c.Ativo === 1 || c.Ativo === true).length,
      vendas: pacote.vendas.length,
      vendasIdentificadas: identificadas,
      devolucoes: pacote.vendas.filter((v) => v.VendaOuDevolucao === "D").length,
      valorVendas: totalVendas,
      compras: (pacote.compras ?? []).length,
      produtos: (pacote.produtos ?? []).length,
      fornecedores: (pacote.fornecedores ?? []).length,
      vendedores: (pacote.vendedores ?? []).length,
      sngpc: pacote.sngpc.length,
    },
    clientes: clientesComPadrao,
    vendas: pacote.vendas.slice(-500).reverse(),
    sngpc: pacote.sngpc,
    // Todos os códigos de barras de cada produto, separados por vírgula. Reposição e margem usam o ProdutoID.
    produtos: (() => {
      const porProduto = new Map<string, string[]>();
      for (const c of pacote.codigos ?? []) {
        const id = String(c.ProdutoID);
        porProduto.set(id, [...(porProduto.get(id) ?? []), String(c.Identificador)]);
      }
      return (pacote.produtos ?? []).map((p) => ({ ...p, Codigos: (porProduto.get(String(p.ProdutoID)) ?? []).join(", ") || null }));
    })(),
    compras: (pacote.compras ?? []).slice(-500).reverse(),
    fornecedores: pacote.fornecedores ?? [],
    vendedores: pacote.vendedores ?? [],
    lojas: pacote.lojas ?? [],
  });
}
