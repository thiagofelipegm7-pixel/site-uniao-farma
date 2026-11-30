import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, papelStaff, usuarioDaSessaoStaff } from "../../../staff-auth";
import { lerPacote, permissoes } from "./dados";

/**
 * Resumo do WebDecisor: totais, períodos e série mensal. As listas vêm da rota /lista, paginadas.
 * Protegido pelo middleware de /api/interno (login da equipe) e pelo papel de quem está logado.
 */

export async function GET(request: NextRequest) {
  const usuario = await usuarioDaSessaoStaff(request.cookies.get(STAFF_COOKIE)?.value);
  if (!usuario) return NextResponse.json({ error: "sessão expirada" }, { status: 401 });
  const papel = papelStaff(usuario);
  const pode = permissoes(papel);

  const r = await lerPacote();
  if ("erro" in r) return NextResponse.json({ error: r.erro }, { status: r.status });
  const { pacote } = r;

  // Devolução (D) desconta da venda (V): o valor líquido do período é venda menos devolução.
  const sinal = (v: Record<string, unknown>) => (v.VendaOuDevolucao === "D" ? -1 : 1);
  const totalVendas = pacote.vendas.reduce((soma, v) => soma + sinal(v) * Number(v.ValorLiquido ?? 0), 0);
  const identificadas = pacote.vendas.filter((v) => Number(v.ClienteID ?? 0) > 0).length;

  // Totais por período (mês atual, 3, 6 e 12 meses) e série mensal dos últimos 12 meses.
  const hoje = new Date();
  const dataDaVenda = (v: Record<string, unknown>) => String(v.Data ?? "").slice(0, 10);
  const inicioDe = (meses: number) => new Date(hoje.getFullYear(), hoje.getMonth() - meses, hoje.getDate()).toISOString().slice(0, 10);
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
    papel,
    permissoes: pode,
    periodos: pode.custo ? periodos : periodos.map(({ cmv, margem, ...resto }) => resto),
    mensal: pode.custo ? mensal : mensal.map(({ cmv, margem, ...resto }) => resto),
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
      compras: pode.compras ? (pacote.compras ?? []).length : 0,
      produtos: (pacote.produtos ?? []).length,
      fornecedores: pode.compras ? (pacote.fornecedores ?? []).length : 0,
      vendedores: pode.funcionarios ? (pacote.vendedores ?? []).length : 0,
      sngpc: pode.sngpc ? pacote.sngpc.length : 0,
    },
  });
}
