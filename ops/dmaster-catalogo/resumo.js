// Resumos do WebDecisor calculados uma vez por envio (no Worker), para o site não precisar carregar o pacote inteiro.
// Datas em horário de Brasília (UTC-3). Devolução (VendaOuDevolucao = "D") desconta da venda.
// Este arquivo não tem acesso a rede nem a KV: recebe o pacote e devolve o resumo. Assim pode ser testado no Node.

const SEM_INFORMACAO = "Não informado";
const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

const iso = (d) => d.toISOString().slice(0, 10);
const diaAdd = (s, n) => { const d = new Date(s + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
const dataDaVenda = (v) => String(v.Data ?? "").slice(0, 10);
const sinalDe = (v) => (v.VendaOuDevolucao === "D" ? -1 : 1);
const temCliente = (v) => Number(v.ClienteID ?? 0) > 0;

/** Agrupa as vendas por uma chave e soma o valor líquido e a quantidade de vendas, do maior para o menor. */
function agrupar(vendas, chave) {
  const mapa = new Map();
  for (const v of vendas) {
    const nome = chave(v) || SEM_INFORMACAO;
    const s = sinalDe(v);
    const g = mapa.get(nome) ?? { nome, valor: 0, vendas: 0 };
    g.valor += s * Number(v.ValorLiquido ?? 0);
    g.vendas += s;
    mapa.set(nome, g);
  }
  return [...mapa.values()].sort((a, b) => b.valor - a.valor);
}

/** Totais de um conjunto de vendas. */
function totais(vendas) {
  let valor = 0, cmv = 0, quantidade = 0, devolucoes = 0, vendasQtd = 0, identificadas = 0;
  for (const v of vendas) {
    const s = sinalDe(v);
    valor += s * Number(v.ValorLiquido ?? 0);
    cmv += s * Number(v.CMV ?? v.ValorCusto ?? 0);
    quantidade += s * Number(v.Qtde ?? 0);
    if (s === 1) { vendasQtd += 1; if (temCliente(v)) identificadas += 1; } else devolucoes += 1;
  }
  return {
    faturamento: valor,
    vendas: vendasQtd,
    devolucoes,
    ticketMedio: vendasQtd ? valor / vendasQtd : 0,
    percentualIdentificadas: vendasQtd ? (identificadas / vendasQtd) * 100 : 0,
    valorLiquido: valor,
    cmv,
    margem: valor - cmv,
    margemPercentual: valor ? ((valor - cmv) / valor) * 100 : 0,
    quantidade,
  };
}

/**
 * Calcula todos os resumos do envio.
 * @param pacote  { loja, geradoEm, recebidoEm, clientes, vendas, sngpc, produtos, compras, fornecedores, vendedores, lojas, codigos }
 * @param agora   instante do cálculo (para testes)
 */
export function calcularResumo(pacote, agora = new Date()) {
  const hoje = iso(new Date(agora.getTime() - 3 * 3600 * 1000));
  const vendas = pacote.vendas ?? [];
  const nomeProduto = new Map((pacote.produtos ?? []).map((p) => [String(p.ProdutoID), String(p.Descricao ?? "")]));

  // Períodos do dashboard e da aba de vendas.
  // Cada período começa no dia 1 do mês (inclui o mês atual), para bater com a série mensal.
  const primeiroDiaHaMeses = (n) => { const [y, m] = hoje.split("-").map(Number); return iso(new Date(Date.UTC(y, m - 1 - n, 1))); };
  const definicoes = [
    { id: "1m", nome: "Mês atual", inicio: primeiroDiaHaMeses(0) },
    { id: "3m", nome: "Últimos 3 meses", inicio: primeiroDiaHaMeses(2) },
    { id: "6m", nome: "Últimos 6 meses", inicio: primeiroDiaHaMeses(5) },
    { id: "12m", nome: "Últimos 12 meses", inicio: primeiroDiaHaMeses(11) },
  ];

  const dashboard = { periodos: {} };
  const periodos = [];
  for (const def of definicoes) {
    const doPeriodo = vendas.filter((v) => dataDaVenda(v) >= def.inicio);
    const t = totais(doPeriodo);

    // Período anterior de mesmo tamanho, para comparar (▲/▼).
    const dias = Math.round((new Date(hoje + "T12:00:00Z") - new Date(def.inicio + "T12:00:00Z")) / 86400000) + 1;
    const inicioAnt = diaAdd(def.inicio, -dias);
    const fimAnt = diaAdd(def.inicio, -1);
    const ant = totais(vendas.filter((v) => dataDaVenda(v) >= inicioAnt && dataDaVenda(v) <= fimAnt));

    const porProduto = agrupar(doPeriodo, (v) => String(v.ProdutoId ?? ""));
    const qtdePorProduto = new Map();
    for (const v of doPeriodo) {
      const id = String(v.ProdutoId ?? "");
      qtdePorProduto.set(id, (qtdePorProduto.get(id) ?? 0) + sinalDe(v) * Number(v.Qtde ?? 0));
    }
    const porDia = DIAS.map((nome) => ({ nome, valor: 0, vendas: 0 }));
    for (const v of doPeriodo) {
      const dia = new Date(dataDaVenda(v) + "T12:00:00Z").getUTCDay();
      porDia[dia].valor += sinalDe(v) * Number(v.ValorLiquido ?? 0);
      porDia[dia].vendas += sinalDe(v);
    }

    dashboard.periodos[def.id] = {
      id: def.id,
      rotulo: def.nome,
      inicio: def.inicio,
      kpis: {
        faturamento: t.faturamento, vendas: t.vendas, devolucoes: t.devolucoes, ticketMedio: t.ticketMedio,
        percentualIdentificadas: t.percentualIdentificadas, cmv: t.cmv, margem: t.margem, margemPercentual: t.margemPercentual,
      },
      anterior: { faturamento: ant.faturamento, vendas: ant.vendas, ticketMedio: ant.ticketMedio, percentualIdentificadas: ant.percentualIdentificadas },
      topProdutos: porProduto.slice(0, 10).map((g) => ({ produto: nomeProduto.get(g.nome) || `Produto ${g.nome}`, valor: g.valor, vendas: g.vendas })),
      topProdutosQuantidade: [...qtdePorProduto.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)
        .map(([id, qtde]) => ({ produto: nomeProduto.get(id) || `Produto ${id}`, quantidade: qtde })),
      porDia,
      porPagamento: agrupar(doPeriodo, (v) => String(v.FormaPagamento ?? "")),
      porCaixa: agrupar(doPeriodo, (v) => (v.Caixa === null || v.Caixa === undefined ? "" : `Caixa ${v.Caixa}`)),
      porConvenio: agrupar(doPeriodo, (v) => String(v.Convenio ?? "")),
      porEntregador: agrupar(doPeriodo, (v) => String(v.Entregador ?? "")),
    };

    periodos.push({ id: def.id, nome: def.nome, inicio: def.inicio, ...t });
  }

  // Série mensal dos últimos 12 meses (independe do período escolhido).
  const [anoHoje, mesHoje] = hoje.split("-").map(Number);
  const mensal = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(Date.UTC(anoHoje, mesHoje - 1 - i, 1));
    const chave = iso(d).slice(0, 7);
    const doMes = vendas.filter((v) => dataDaVenda(v).slice(0, 7) === chave);
    const t = totais(doMes);
    mensal.push({
      mes: chave,
      rotulo: `${MESES[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`,
      valor: t.faturamento,
      vendas: t.vendas,
      percentualIdentificadas: t.percentualIdentificadas,
      cmv: t.cmv,
      margem: t.margem,
    });
  }

  const doAno = vendas.filter((v) => dataDaVenda(v) >= definicoes[3].inicio);
  const tAno = totais(doAno);

  return {
    loja: pacote.loja,
    geradoEm: pacote.geradoEm ?? null,
    recebidoEm: pacote.recebidoEm ?? null,
    calculadoEm: agora.toISOString(),
    resumo: {
      clientes: (pacote.clientes ?? []).length,
      clientesAtivos: (pacote.clientes ?? []).filter((c) => c.Ativo === 1 || c.Ativo === true).length,
      vendas: vendas.length,
      vendasIdentificadas: vendas.filter(temCliente).length,
      devolucoes: vendas.filter((v) => v.VendaOuDevolucao === "D").length,
      valorVendas: tAno.faturamento,
      compras: (pacote.compras ?? []).length,
      produtos: (pacote.produtos ?? []).length,
      fornecedores: (pacote.fornecedores ?? []).length,
      vendedores: (pacote.vendedores ?? []).length,
      sngpc: (pacote.sngpc ?? []).length,
    },
    periodos,
    mensal,
    dashboard,
  };
}
