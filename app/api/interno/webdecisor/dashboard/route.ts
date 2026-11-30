import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, papelStaff, usuarioDaSessaoStaff } from "../../../../staff-auth";
import { lerResumo, permissoes, semCustoNosResumos } from "../dados";

/**
 * Indicadores do dashboard, vindos do resumo calculado pelo Worker a cada envio.
 * Margem e custo só aparecem para quem tem a permissão de custo.
 * Parâmetro: periodo = 1m | 3m | 6m | 12m (padrão 12m).
 */

const PERIODOS_VALIDOS = ["1m", "3m", "6m", "12m"];

export async function GET(request: NextRequest) {
  const usuario = await usuarioDaSessaoStaff(request.cookies.get(STAFF_COOKIE)?.value);
  if (!usuario) return NextResponse.json({ error: "sessão expirada" }, { status: 401 });
  const papel = papelStaff(usuario);
  const pode = permissoes(papel);

  const r = await lerResumo();
  if ("erro" in r) return NextResponse.json({ error: r.erro }, { status: r.status });
  const d = r.resumo;

  const pedido = request.nextUrl.searchParams.get("periodo") ?? "12m";
  const periodo = PERIODOS_VALIDOS.includes(pedido) ? pedido : "12m";
  const bloco = d.dashboard.periodos[periodo];
  if (!bloco) return NextResponse.json({ error: "período indisponível" }, { status: 404 });

  const kpis = pode.custo ? bloco.kpis : Object.fromEntries(Object.entries(bloco.kpis).filter(([k]) => !["cmv", "margem", "margemPercentual"].includes(k)));

  return NextResponse.json({
    papel,
    periodo,
    rotulo: bloco.rotulo,
    inicio: bloco.inicio,
    kpis,
    anterior: bloco.anterior,
    porDia: bloco.porDia,
    mensal: semCustoNosResumos(d.mensal, pode.custo),
    topProdutos: bloco.topProdutos,
    topProdutosQuantidade: bloco.topProdutosQuantidade,
    porPagamento: bloco.porPagamento,
    porCaixa: bloco.porCaixa,
    porConvenio: bloco.porConvenio,
    porEntregador: bloco.porEntregador,
  });
}
