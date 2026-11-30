import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, papelStaff, usuarioDaSessaoStaff } from "../../../staff-auth";
import { lerResumo, permissoes, semCustoNosResumos } from "./dados";

/**
 * Resumo do WebDecisor: totais, períodos e série mensal. Vem pronto do Worker (calculado a cada envio),
 * então não baixa o pacote inteiro. As listas vêm da rota /lista, paginadas.
 * Protegido pelo middleware de /api/interno (login da equipe) e pelo papel de quem está logado.
 */

export async function GET(request: NextRequest) {
  const usuario = await usuarioDaSessaoStaff(request.cookies.get(STAFF_COOKIE)?.value);
  if (!usuario) return NextResponse.json({ error: "sessão expirada" }, { status: 401 });
  const papel = papelStaff(usuario);
  const pode = permissoes(papel);

  const r = await lerResumo();
  if ("erro" in r) return NextResponse.json({ error: r.erro }, { status: r.status });
  const d = r.resumo;

  return NextResponse.json({
    papel,
    permissoes: pode,
    periodos: semCustoNosResumos(d.periodos, pode.custo),
    mensal: semCustoNosResumos(d.mensal, pode.custo),
    loja: d.loja,
    geradoEm: d.geradoEm,
    recebidoEm: d.recebidoEm,
    calculadoEm: d.calculadoEm,
    resumo: {
      ...d.resumo,
      compras: pode.compras ? d.resumo.compras : 0,
      fornecedores: pode.compras ? d.resumo.fornecedores : 0,
      vendedores: pode.funcionarios ? d.resumo.vendedores : 0,
      sngpc: pode.sngpc ? d.resumo.sngpc : 0,
    },
  });
}
