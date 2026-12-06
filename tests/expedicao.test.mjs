import assert from "node:assert/strict";
import test from "node:test";
import {
  agruparItensPrateleira,
  classificarSla,
  codigosBarrasIguais,
  detectarAlertasFarmacia,
  filtrarFilaExpedicao,
  gerarHtmlEtiquetaSacola,
  linkItemEmFalta,
  linkRetiradaPronta,
  linkSaiuEntrega,
  linkWhatsappCliente,
  normalizarChaveProduto,
  opcoesEtiquetaDoPedido,
  proximaEtapaSeparacao,
  setorDePrateleira,
} from "../app/expedicao.ts";

test("classificarSla separa normal, atenção (30m+) e atrasado (45m+)", () => {
  const base = Date.parse("2026-11-30T14:00:00.000Z");
  assert.deepEqual(classificarSla("2026-11-30T14:00:00.000Z", base), { minutos: 0, nivel: "normal" });
  assert.deepEqual(classificarSla("2026-11-30T14:00:00.000Z", base + 29 * 60_000), { minutos: 29, nivel: "normal" });
  assert.deepEqual(classificarSla("2026-11-30T14:00:00.000Z", base + 30 * 60_000), { minutos: 30, nivel: "atencao" });
  assert.deepEqual(classificarSla("2026-11-30T14:00:00.000Z", base + 45 * 60_000), { minutos: 45, nivel: "atrasado" });
});

test("filtrarFilaExpedicao filtra por etapa (incluindo saida), modo e busca", () => {
  const pedidos = [
    { codigo: "UF-101", modo: "casa", itens: [{ nome: "Dipirona 1g" }], logistica: { etapa: "pendente" } },
    { codigo: "UF-102", modo: "retirar", itens: [{ nome: "Losartana 50mg" }], logistica: { etapa: "pronto" } },
    { codigo: "UF-103", modo: "casa", itens: [{ nome: "Insulina Glargina" }], logistica: { etapa: "em_entrega" } },
    { codigo: "UF-104", modo: "retirar", itens: [{ nome: "Vitamina D" }], logistica: { etapa: "aguardando_retirada" } },
  ];

  assert.equal(filtrarFilaExpedicao(pedidos, { etapa: "todas", modo: "todos", busca: "" }).length, 4);
  assert.deepEqual(
    filtrarFilaExpedicao(pedidos, { etapa: "saida", modo: "todos", busca: "" }).map((p) => p.codigo),
    ["UF-103", "UF-104"],
  );
  assert.deepEqual(
    filtrarFilaExpedicao(pedidos, { etapa: "todas", modo: "retirar", busca: "" }).map((p) => p.codigo),
    ["UF-102", "UF-104"],
  );
  assert.deepEqual(
    filtrarFilaExpedicao(pedidos, { etapa: "todas", modo: "todos", busca: "insulina" }).map((p) => p.codigo),
    ["UF-103"],
  );
  assert.deepEqual(
    filtrarFilaExpedicao(pedidos, { etapa: "pronto", modo: "retirar", busca: "102" }).map((p) => p.codigo),
    ["UF-102"],
  );
});

test("linkRetiradaPronta gera wa.me com ou sem telefone normalizado", () => {
  const comTelefone = linkRetiradaPronta("(31) 99988-7766", { codigo: "UF-200", unidade: "nacoes" });
  assert.ok(comTelefone.startsWith("https://wa.me/5531999887766?text="));
  assert.ok(decodeURIComponent(comTelefone).includes("#UF-200"));
  assert.ok(decodeURIComponent(comTelefone).includes("Nações Unidas"));

  const semTelefone = linkRetiradaPronta(null, { codigo: "UF-201", unidade: "fatima" });
  assert.ok(semTelefone.startsWith("https://wa.me/?text="));
  assert.ok(decodeURIComponent(semTelefone).includes("Nossa Senhora de Fátima"));
});

test("gerarHtmlEtiquetaSacola gera layout 80mm, escapa HTML e exibe flags e notas", () => {
  const html = gerarHtmlEtiquetaSacola({
    codigo: "UF-300",
    unidade: "itacolomi",
    modo: "casa",
    criadoEm: "2026-11-30T16:30:00.000Z",
    totalCentavos: 12490,
    responsavel: "Ana <Balcão>",
    itens: [
      { nome: "Dipirona 500mg", quantidade: 2, estado: "separado", nota: "" },
      { nome: "Paracetamol <Genérico>", quantidade: 1, estado: "substituido", nota: "Tylenol 750mg" },
    ],
    opcoes: {
      maquininha: true,
      troco: false,
      receita: true,
      geladeira: false,
      observacao: 'Entregar p/ "João" & Maria',
    },
  });

  assert.ok(html.includes("@page { size: 80mm auto; margin: 4mm; }"));
  assert.ok(html.includes("#UF-300"));
  assert.ok(html.includes("ENTREGA"));
  assert.ok(html.includes("MAQUININHA"));
  assert.ok(html.includes("RECOLHER RECEITA"));
  assert.ok(!html.includes("TROCO"));
  assert.ok(!html.includes("GELADEIRA"));
  assert.ok(html.includes("[SUBSTITUÍDO (Tylenol 750mg)]"));
  assert.ok(html.includes("124,90"));
  assert.ok(!html.includes("<Balcão>"));
  assert.ok(html.includes("Ana &lt;Balcão&gt;"));
  assert.ok(html.includes("Paracetamol &lt;Genérico&gt;"));
  assert.ok(html.includes("Entregar p/ &quot;João&quot; &amp; Maria"));
});

test("detectarAlertasFarmacia identifica receita/controlados e termolábeis", () => {
  const chavesReceita = new Set([normalizarChaveProduto("Amoxicilina 500mg 21cps")]);
  const alertas = detectarAlertasFarmacia(
    [
      { nome: "Amoxicilina 500mg 21cps" },
      { nome: "Insulina Lantus SoloStar 100UI/ml" },
      { nome: "Sabonete Líquido Neutro" },
    ],
    chavesReceita,
  );
  assert.equal(alertas.receita, true);
  assert.equal(alertas.geladeira, true);
  assert.deepEqual(alertas.itensReceita, ["Amoxicilina 500mg 21cps"]);
  assert.deepEqual(alertas.itensGeladeira, ["Insulina Lantus SoloStar 100UI/ml"]);
});

test("linkSaiuEntrega gera wa.me com e sem shareLink", () => {
  const comLink = linkSaiuEntrega("(31) 99988-7766", {
    codigo: "UF-400",
    unidade: "nacoes",
    shareLink: "https://share.lalamove.com/abc",
  });
  assert.ok(comLink.startsWith("https://wa.me/5531999887766?text="));
  assert.ok(decodeURIComponent(comLink).includes("https://share.lalamove.com/abc"));

  const semLink = linkSaiuEntrega(null, { codigo: "UF-401", unidade: "itacolomi" });
  assert.ok(semLink.startsWith("https://wa.me/?text="));
  assert.ok(decodeURIComponent(semLink).includes("Itacolomi"));
});

test("filtrarFilaExpedicao também busca por cliente, telefone, endereço e EAN", () => {
  const pedidos = [
    {
      codigo: "UF-501",
      modo: "casa",
      itens: [{ nome: "Dipirona 1g", ean: "7891234567890" }],
      logistica: { etapa: "pendente" },
      cliente: { nome: "Maria Silva", telefone: "5531988887777", endereco: "Rua Inglaterra, 162, Nações Unidas" },
    },
    {
      codigo: "UF-502",
      modo: "retirar",
      itens: [{ nome: "Neosaldina", ean: "7896094921979" }],
      logistica: { etapa: "pendente" },
      cliente: { nome: "João Souza", telefone: "5531977776666", endereco: null },
    },
  ];
  assert.deepEqual(filtrarFilaExpedicao(pedidos, { etapa: "todas", modo: "todos", busca: "maria" }).map((p) => p.codigo), ["UF-501"]);
  assert.deepEqual(filtrarFilaExpedicao(pedidos, { etapa: "todas", modo: "todos", busca: "988887777" }).map((p) => p.codigo), ["UF-501"]);
  assert.deepEqual(filtrarFilaExpedicao(pedidos, { etapa: "todas", modo: "todos", busca: "inglaterra" }).map((p) => p.codigo), ["UF-501"]);
  assert.deepEqual(filtrarFilaExpedicao(pedidos, { etapa: "todas", modo: "todos", busca: "7896094921979" }).map((p) => p.codigo), ["UF-502"]);
});

test("opcoesEtiquetaDoPedido preenche pagamento, troco e alertas automaticamente", () => {
  const pixCasa = opcoesEtiquetaDoPedido({ modo: "casa", pagamento: "Pix", receita: true, geladeira: false });
  assert.equal(pixCasa.pagamento, "ja_pago");
  assert.equal(pixCasa.receita, true);
  assert.equal(pixCasa.geladeira, false);
  assert.equal(pixCasa.maquininha, false);

  const dinheiroTroco = opcoesEtiquetaDoPedido({ modo: "casa", pagamento: "Dinheiro (troco para R$ 100,00)", trocoCentavos: 2500 });
  assert.equal(dinheiroTroco.pagamento, "dinheiro");
  assert.equal(dinheiroTroco.troco, true);
  assert.ok(dinheiroTroco.observacao.includes("25,00"));

  const dinheiroSemTroco = opcoesEtiquetaDoPedido({ modo: "casa", pagamento: "Dinheiro (sem troco)", trocoCentavos: 0 });
  assert.equal(dinheiroSemTroco.pagamento, "dinheiro_sem_troco");
  assert.equal(dinheiroSemTroco.troco, false);

  const cartao = opcoesEtiquetaDoPedido({ modo: "casa", pagamento: "Cartão de crédito" });
  assert.equal(cartao.pagamento, "maquininha");
  assert.equal(cartao.maquininha, true);
});

test("gerarHtmlEtiquetaSacola exibe e escapa dados do cliente quando informados", () => {
  const html = gerarHtmlEtiquetaSacola({
    codigo: "UF-600",
    unidade: "nacoes",
    modo: "casa",
    criadoEm: "2026-12-05T13:00:00.000Z",
    totalCentavos: 4590,
    cliente: { nome: "Ana <VIP>", telefone: "(31) 99999-0000", endereco: "Rua A, 10 & Fundos" },
    itens: [{ nome: "Soro Fisiológico", quantidade: 1, estado: "separado" }],
    opcoes: { maquininha: false, troco: false, receita: false, geladeira: false, observacao: "", pagamento: "ja_pago" },
  });
  assert.ok(html.includes("Ana &lt;VIP&gt;"));
  assert.ok(html.includes("Rua A, 10 &amp; Fundos"));
  assert.ok(html.includes("Só Entregar"));
  assert.ok(!html.includes('<section class="flags">'));
  assert.ok(!html.includes("Maquininha"));
  assert.ok(!html.includes("Troco"));
  assert.ok(!html.includes("Recolher receita"));
  assert.ok(!html.includes("Geladeira"));
  assert.ok(html.includes("Rota no Google Maps"));
  assert.ok(html.includes("<svg"));
});

test("linkItemEmFalta, linkWhatsappCliente e proximaEtapaSeparacao funcionam corretamente", () => {
  assert.equal(linkWhatsappCliente("(31) 99988-7766"), "https://wa.me/5531999887766");
  assert.equal(linkWhatsappCliente(null), null);

  const falta = linkItemEmFalta("(31) 99988-7766", { codigo: "UF-700", unidade: "nacoes", itemNome: "Dipirona 1g", nomeCliente: "Carlos" });
  assert.ok(falta.startsWith("https://wa.me/5531999887766?text="));
  assert.ok(decodeURIComponent(falta).includes("Carlos"));
  assert.ok(decodeURIComponent(falta).includes("Dipirona 1g"));

  assert.equal(proximaEtapaSeparacao("pendente", [{ estado: "pendente" }, { estado: "pendente" }], false), "pendente");
  assert.equal(proximaEtapaSeparacao("pendente", [{ estado: "separado" }, { estado: "pendente" }], false), "separando");
  assert.equal(proximaEtapaSeparacao("separando", [{ estado: "separado" }, { estado: "substituido" }], true), "pronto");
  assert.equal(proximaEtapaSeparacao("aguardando_cliente", [{ estado: "separado" }], true), "separando");
});

test("agruparItensPrateleira soma produtos pendentes por setor e ignora separados/indisponíveis", () => {
  assert.equal(setorDePrateleira("Insulina Lantus 100UI", "Medicamentos"), "Geladeira / Termolábil");
  assert.equal(setorDePrateleira("Dipirona 1g", "Medicamentos"), "Medicamentos");
  assert.equal(setorDePrateleira("Creme Nivea", "Cuidado Diário"), "Perfumaria e Higiene");
  assert.equal(setorDePrateleira("Fralda G", "Infantil e Gestante"), "Infantil e Gestante");

  const pedidos = [
    {
      id: "p1",
      codigo: "UF-801",
      itens: [
        { nome: "Dipirona 1g", quantidade: 2, ean: "7899547500356", foto: "/produtos/7899547500356.webp", categoria: "Medicamentos" },
        { nome: "Carmed Cereja", quantidade: 1, ean: "7897947614734", categoria: "Cuidado Diário" },
        { nome: "Item Em Falta", quantidade: 1, categoria: "Medicamentos" },
      ],
      logistica: { itens: [{ estado: "pendente" }, { estado: "separado" }, { estado: "indisponivel" }] },
    },
    {
      id: "p2",
      codigo: "UF-802",
      itens: [
        { nome: "Dipirona 1g Prati", quantidade: 3, ean: "7899547500356", categoria: "Medicamentos" },
        { nome: "Insulina Lantus", quantidade: 1, categoria: "Medicamentos" },
      ],
      logistica: { itens: [{ estado: "pendente" }, { estado: "pendente" }] },
    },
  ];
  const lista = agruparItensPrateleira(pedidos);
  assert.equal(lista.length, 2);
  // Geladeira vem antes de Medicamentos na ordem de corredores
  assert.equal(lista[0].setor, "Geladeira / Termolábil");
  assert.equal(lista[0].nome, "Insulina Lantus");
  assert.equal(lista[1].setor, "Medicamentos");
  assert.equal(lista[1].quantidadeTotal, 5);
  assert.equal(lista[1].foto, "/produtos/7899547500356.webp");
  assert.deepEqual(lista[1].pedidos, [
    { id: "p1", codigo: "UF-801", indice: 0, quantidade: 2 },
    { id: "p2", codigo: "UF-802", indice: 0, quantidade: 3 },
  ]);
});

test("codigosBarrasIguais compara EAN exato e tolera zero à esquerda entre EAN-13 e GTIN-14", () => {
  assert.equal(codigosBarrasIguais("7896094921979", "7896094921979"), true);
  assert.equal(codigosBarrasIguais("07896094921979", "7896094921979"), true);
  assert.equal(codigosBarrasIguais("7896094921979", "07896094921979"), true);
  assert.equal(codigosBarrasIguais(" 789-6094-921979 ", "7896094921979"), true);
  assert.equal(codigosBarrasIguais("7896094921979", "7896094921978"), false);
  assert.equal(codigosBarrasIguais("", "7896094921979"), false);
  assert.equal(codigosBarrasIguais(null, undefined), false);
});
