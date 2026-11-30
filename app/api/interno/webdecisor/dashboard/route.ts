import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, papelStaff, usuarioDaSessaoStaff } from "../../../../staff-auth";
import { lerPacote, permissoes, type Linha } from "../dados";

/**
 * Indicadores do dashboard, calculados no servidor a partir do envio.
 * Margem e custo só aparecem para quem tem a permissão de custo (admin e gerente, conforme permissoes()).
 * Parâmetro: periodo = 1m | 3m | 6m | 12m (padrão 12m).
 */

const SEM_INFORMACAO = "Não informado";
const PERIODOS: Record<string, { meses: number; rotulo: string }> = {
  "1m": { meses: 0, rotulo: "Mês atual" },
  "3m": { meses: 3, rotulo: "Últimos 3 meses" },
  "6m": { meses: 6, rotulo: "Últimos 6 meses" },
  "12m": { meses: 12, rotulo: "Últimos 12 meses" },
};

type Grupo = { nome: string; valor: number; vendas: number };

/** Agrupa as vendas por uma chave e soma o valor líquido (devolução desconta). */
function agrupar(vendas: Linha[], chave: (v: Linha) => string): Grupo[] {
  const mapa = new Map<string, Grupo>();
  for (const v of vendas) {
    const nome = chave(v) || SEM_INFORMACAO;
    const sinal = v.VendaOuDevolucao === "D" ? -1 : 1;
    const g = mapa.get(nome) ?? { nome, valor: 0, vendas: 0 };
    g.valor += sinal * Number(v.ValorLiquido ?? 0);
    g.vendas += sinal;
    mapa.set(nome, g);
  }
  return [...mapa.values()].sort((a, b) => b.valor - a.valor);
}

export async function GET(request: NextRequest) {
  const usuario = await usuarioDaSessaoStaff(request.cookies.get(STAFF_COOKIE)?.value);
  if (!usuario) return NextResponse.json({ error: "sessão expirada" }, { status: 401 });
  const papel = papelStaff(usuario);
  const pode = permissoes(papel);

  const r = await lerPacote();
  if ("erro" in r) return NextResponse.json({ error: r.erro }, { status: r.status });
  const { pacote } = r;

  const chavePeriodo = request.nextUrl.searchParams.get("periodo") ?? "12m";
  const periodo = PERIODOS[chavePeriodo] ? chavePeriodo : "12m";
  const hoje = new Date();
  const inicio = periodo === "1m"
    ? `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, "0")}-01`
    : new Date(hoje.getFullYear(), hoje.getMonth() - PERIODOS[periodo].meses, hoje.getDate()).toISOString().slice(0, 10);

  const dataDaVenda = (v: Linha) => String(v.Data ?? "").slice(0, 10);
  const vendas = pacote.vendas.filter((v) => dataDaVenda(v) >= inicio);

  // Indicadores principais.
  let valor = 0, cmv = 0, qVendas = 0, qDevolucoes = 0, identificadas = 0;
  for (const v of vendas) {
    const s = v.VendaOuDevolucao === "D" ? -1 : 1;
    valor += s * Number(v.ValorLiquido ?? 0);
    cmv += s * Number(v.CMV ?? v.ValorCusto ?? 0);
    if (s === 1) qVendas += 1; else qDevolucoes += 1;
    if (s === 1 && Number(v.ClienteID ?? 0) > 0) identificadas += 1;
  }
  const kpis = {
    faturamento: valor,
    vendas: qVendas,
    devolucoes: qDevolucoes,
    ticketMedio: qVendas ? valor / qVendas : 0,
    percentualIdentificadas: qVendas ? (identificadas / qVendas) * 100 : 0,
    ...(pode.custo ? { cmv, margem: valor - cmv, margemPercentual: valor ? ((valor - cmv) / valor) * 100 : 0 } : {}),
  };

  // Evolução mensal dos últimos 12 meses (independe do período escolhido).
  const mensal: Array<{ mes: string; rotulo: string; valor: number; vendas: number }> = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    const chave = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const doMes = pacote.vendas.filter((v) => dataDaVenda(v).slice(0, 7) === chave);
    const g = agrupar(doMes, () => "total")[0] ?? { valor: 0, vendas: 0 };
    mensal.push({ mes: chave, rotulo: d.toLocaleDateString("pt-BR", { month: "short", year: "2-digit" }), valor: g.valor, vendas: g.vendas });
  }

  // Top 10 produtos por valor vendido no período.
  const nomeProduto = new Map<string, string>();
  for (const p of pacote.produtos ?? []) nomeProduto.set(String(p.ProdutoID), String(p.Descricao ?? ""));
  const porProduto = agrupar(vendas, (v) => String(v.ProdutoId ?? ""));
  const topProdutos = porProduto.slice(0, 10).map((g) => ({
    produto: nomeProduto.get(g.nome) || `Produto ${g.nome}`,
    valor: g.valor,
    vendas: g.vendas,
  }));

  return NextResponse.json({
    papel,
    periodo,
    rotulo: PERIODOS[periodo].rotulo,
    inicio,
    kpis,
    mensal,
    topProdutos,
    porPagamento: agrupar(vendas, (v) => String(v.FormaPagamento ?? "")),
    porCaixa: agrupar(vendas, (v) => (v.Caixa === null || v.Caixa === undefined ? "" : `Caixa ${v.Caixa}`)),
    porConvenio: agrupar(vendas, (v) => String(v.Convenio ?? "")),
    porEntregador: agrupar(vendas, (v) => String(v.Entregador ?? "")),
  });
}
