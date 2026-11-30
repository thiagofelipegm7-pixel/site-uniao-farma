import assert from "node:assert/strict";
import test from "node:test";
import {
  classificarSla,
  detectarAlertasFarmacia,
  filtrarFilaExpedicao,
  gerarHtmlEtiquetaSacola,
  linkRetiradaPronta,
  linkSaiuEntrega,
  normalizarChaveProduto,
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
