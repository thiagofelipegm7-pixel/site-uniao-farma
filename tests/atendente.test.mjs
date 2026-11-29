import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const A = await import("../app/atendente-nucleo.ts");
const { carregarCatalogoCompleto, formatBRL, slugify } = await import("../app/nacoes-unidas/produtos/catalogo.ts");
const ler = (a) => readFile(new URL(`../${a}`, import.meta.url), "utf8");

function falar(texto, extra = {}) {
  return A.responderAtendente({ mensagens: [{ papel: "usuario", texto }], ...extra });
}

function produtoLivreDoCatalogo() {
  const r = A.buscarNoCatalogo("protetor solar", 8);
  if (r.permitidos.length) return r.permitidos[0];
  const r2 = A.buscarNoCatalogo("fralda", 8);
  if (r2.permitidos.length) return r2.permitidos[0];
  const r3 = A.buscarNoCatalogo("shampoo", 8);
  if (r3.permitidos.length) return r3.permitidos[0];
  throw new Error("catálogo sem produto permitido de teste");
}

test("Anvisa: sintoma, indicação e 'remédio pra' viram recado fixo, sem lista de produtos", () => {
  for (const q of [
    "remedio pra dor",
    "remédio para dor de cabeça",
    "o que tomar para febre",
    "dor de cabeça",
    "estou com febre",
    "me indica um antibiótico",
    "qual medicamento para gripe",
    "posologia da dipirona",
    "tem controlado?",
  ]) {
    const r = falar(q);
    assert.equal(r.intencao, "farmacia", q);
    assert.equal(r.texto, A.MENSAGEM_FARMACIA, q);
    assert.equal(r.produtos.length, 0, q);
    assert.ok(r.whatsapp?.href.startsWith("https://wa.me/"), q);
    assert.match(r.whatsapp.href, /utm_campaign=atendente/, q);
    assert.match(r.whatsapp.rotulo, /farmacêutico/i, q);
    assert.doesNotMatch(r.texto, /dipirona|paracetamol|dorflex|cimegripe/i, q);
  }
});

test("Anvisa: pergunta por medicamento nomeado (inclusive MIP) não lista o item e manda ao farmacêutico", () => {
  for (const q of ["tem dipirona?", "vocês vendem paracetamol", "quero dorflex", "tem amoxicilina"]) {
    const r = falar(q);
    assert.equal(r.intencao, "farmacia", q);
    assert.equal(r.produtos.length, 0, q);
    assert.equal(r.texto, A.MENSAGEM_FARMACIA, q);
  }
});

test("Anvisa: classificação da IA não derruba a trava nem inventa busca de remédio", () => {
  const fala = "o que tomar para febre";
  const limpa = A.limparClassificacaoIA({ intencao: "produto", busca: "dipirona", loja: "nacoes" }, fala);
  assert.equal(limpa?.intencao, "farmacia");
  assert.equal(limpa?.busca, "");
  const r = A.responderAtendente({
    mensagens: [{ papel: "usuario", texto: fala }],
    intencao: limpa.intencao,
    busca: limpa.busca,
  });
  assert.equal(r.produtos.length, 0);
  assert.equal(r.texto, A.MENSAGEM_FARMACIA);
});

test("catálogo: produto permitido vem com preço real, sem medicamento na lista", () => {
  const amostra = produtoLivreDoCatalogo();
  const r = falar("tem protetor solar?");
  assert.equal(r.intencao, "produto", r.texto);
  assert.ok(r.produtos.length > 0, r.texto);
  assert.ok(r.produtos.some((p) => p.precoFmt === amostra.precoFmt && p.slug === amostra.slug), amostra.nome);
  const itens = carregarCatalogoCompleto().itens;
  for (const p of r.produtos) {
    const bruto = itens.find((i) => slugify(i.nome) === p.slug);
    assert.ok(bruto, `item ${p.nome} existe no catálogo`);
    assert.equal(p.precoFmt, formatBRL(bruto.preco), p.nome);
    assert.equal(bruto.isMIP, false, p.nome);
    assert.notEqual(bruto.categoria, "Medicamentos", p.nome);
    assert.equal(A.ehItemMedicamento(bruto), false, p.nome);
  }
});

test("preço e estoque só saem do catálogo: busca de item inexistente não inventa valor", () => {
  const r = falar("tem zirconioespacial xyzzy 999?");
  assert.equal(r.intencao, "produto");
  assert.equal(r.produtos.length, 0);
  assert.doesNotMatch(r.texto, /R\$\s*\d/);
});

test("horários e endereços vêm do site-config, inclusive Rua Inglaterra", () => {
  const horas = falar("qual o horário de funcionamento?");
  assert.equal(horas.intencao, "horarios");
  assert.match(horas.texto, /Rua Inglaterra, 162/);
  assert.match(horas.texto, /Nações Unidas/);
  assert.match(horas.texto, /08:00–21:00/);
  const end = falar("qual o endereço da loja?");
  assert.equal(end.intencao, "endereco");
  assert.match(end.texto, /Rua Inglaterra, 162/);
  assert.match(end.texto, /Rua Cláudio, 902/);
});

test("entrega usa bairros e taxa oficial do site, sem inventar cotação de motoboy", () => {
  const r = falar("vocês entregam em Nações Unidas?");
  assert.equal(r.intencao, "entrega");
  assert.match(r.texto, /Nações Unidas/);
  assert.match(r.texto, /R\$\s*1,00/);
  assert.doesNotMatch(r.texto, /Lalamove|Uber Direct|Motoboys/i);
});

test("LGPD: CPF não entra na resposta útil e o aviso pede WhatsApp, sem ecoar o número", () => {
  assert.equal(A.contemCpf("meu cpf é 123.456.789-09"), true);
  assert.equal(A.contemCpf("cep 34590-010"), false);
  const r = falar("meu cpf é 123.456.789-09");
  assert.equal(r.texto, A.AVISO_PRIVACIDADE);
  assert.doesNotMatch(r.texto, /123\.456\.789-09/);
  assert.equal(A.textoSemCpf("ola 123.456.789-09 tudo"), "ola tudo");
});

test("pedido: não inventa status e aponta para WhatsApp ou meus pedidos", () => {
  const r = falar("onde está meu pedido?");
  assert.equal(r.intencao, "pedido");
  assert.match(r.texto, /Meus pedidos|WhatsApp/i);
  assert.doesNotMatch(r.texto, /saiu para entrega|está a caminho/);
});

test("lerMensagens valida tamanho e exige fala do usuário", () => {
  assert.equal(A.lerMensagens(null), null);
  assert.equal(A.lerMensagens([]), null);
  assert.equal(A.lerMensagens([{ papel: "assistente", texto: "oi" }]), null);
  const ok = A.lerMensagens([{ papel: "usuario", texto: "  horário  " }]);
  assert.equal(ok?.[0].texto, "horário");
});

test("UI não abre wa.me sozinha, some em /interno e /reserva, e a rota não grava texto", async () => {
  const ui = await ler("app/Atendente.tsx");
  assert.doesNotMatch(ui, /window\.open|location\.href\s*=/);
  assert.match(ui, /pathname\.startsWith\("\/interno"\)/);
  assert.match(ui, /pathname\.startsWith\("\/reserva"\)/);
  assert.match(ui, /localStorage/);
  assert.match(ui, /uf_atendente_historico/);
  const rota = await ler("app/api/atendente/route.ts");
  assert.match(rota, /registrarUsoIA\("atendente"/);
  assert.match(rota, /segredo\("GEMINI_API_KEY"\)/);
  assert.match(rota, /MODELO_IA/);
  assert.doesNotMatch(rota, /prepare\([^\)]*mensagen/i);
  const layout = await ler("app/layout.tsx");
  assert.match(layout, /<Atendente \/>/);
});
