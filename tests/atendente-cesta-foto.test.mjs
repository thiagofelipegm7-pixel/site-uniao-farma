import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const A = await import("../app/atendente-nucleo.ts");
const { itemCestaDoAtendente, UNIDADE_ATENDENTE } = await import("../app/atendente-cesta.ts");
const { adicionar, ESTADO_VAZIO, subtotalCentavos } = await import("../app/reserva/reserva-store.ts");
const { carregarCatalogoCompleto, formatBRL, slugify } = await import("../app/nacoes-unidas/produtos/catalogo.ts");

const ler = (a) => readFile(new URL(`../${a}`, import.meta.url), "utf8");

function produtoLivre() {
  const r = A.buscarNoCatalogo("protetor solar", 8);
  if (r.permitidos.length) return r.permitidos[0];
  const r2 = A.buscarNoCatalogo("fralda", 8);
  if (r2.permitidos.length) return r2.permitidos[0];
  throw new Error("catálogo sem produto permitido de teste");
}

test("card do catálogo traz preço em centavos e foto oficiais, sem medicamento", () => {
  const r = A.buscarNoCatalogo("protetor solar", 8);
  assert.ok(r.permitidos.length > 0, "deveria achar protetor");
  const itens = carregarCatalogoCompleto().itens;
  for (const p of r.permitidos) {
    const bruto = itens.find((i) => slugify(i.nome) === p.slug);
    assert.ok(bruto, p.nome);
    assert.equal(p.precoFmt, formatBRL(bruto.preco), p.nome);
    assert.equal(p.precoCentavos, Math.round(bruto.preco * 100), p.nome);
    assert.ok(Number.isInteger(p.precoCentavos) && p.precoCentavos > 0, p.nome);
    assert.equal(A.ehItemMedicamento(bruto), false, p.nome);
    if (p.foto) assert.match(p.foto, /^\/produtos\/.+\.webp$/);
  }
});

test("Pôr na cesta usa o mesmo store da página do produto, com o preço do catálogo", () => {
  const produto = produtoLivre();
  const item = itemCestaDoAtendente(produto);
  assert.ok(item);
  assert.equal(item.unitId, UNIDADE_ATENDENTE);
  assert.equal(item.unitId, "nacoes");
  assert.equal(item.precoCentavos, produto.precoCentavos);
  assert.equal(item.slug, produto.slug);
  const estado = adicionar(ESTADO_VAZIO, item, 1);
  assert.equal(estado.itens.length, 1);
  assert.equal(estado.itens[0].nome, produto.nome);
  assert.equal(estado.itens[0].precoCentavos, produto.precoCentavos);
  assert.equal(estado.itens[0].slug, produto.slug);
  assert.equal(subtotalCentavos(estado.itens), produto.precoCentavos);
  const deNovo = adicionar(estado, item, 1);
  assert.equal(deNovo.itens[0].qtd, 2);
  assert.equal(subtotalCentavos(deNovo.itens), produto.precoCentavos * 2);
});

test("Pôr na cesta recusa card sem preço válido ou indisponível", () => {
  const base = produtoLivre();
  assert.equal(itemCestaDoAtendente({ ...base, precoCentavos: 0 }), null);
  assert.equal(itemCestaDoAtendente({ ...base, precoCentavos: 19.9 }), null);
  assert.equal(itemCestaDoAtendente({ ...base, disponivel: false }), null);
  assert.equal(itemCestaDoAtendente({ ...base, slug: "" }), null);
});

test("Anvisa: foto de medicamento, receita ou MIP vira recado fixo, sem lista e sem cesta", () => {
  for (const id of [
    { tipo: "medicamento", nome: "Dipirona 500mg" },
    { tipo: "receita", nome: "receita de amoxicilina" },
    { tipo: "produto", nome: "Dipirona 500mg" },
    { tipo: "produto", nome: "Novalgina" },
    { tipo: "produto", nome: "Dorflex" },
  ]) {
    const r = A.responderFotoAtendente(id);
    assert.equal(r.intencao, "farmacia", id.nome);
    assert.equal(r.texto, A.MENSAGEM_FARMACIA, id.nome);
    assert.equal(r.produtos.length, 0, id.nome);
    assert.ok(r.whatsapp?.href.startsWith("https://wa.me/"), id.nome);
    assert.match(r.whatsapp.href, /utm_campaign=atendente/, id.nome);
    assert.doesNotMatch(r.texto, /dipirona|novalgina|dorflex|amoxicilina|R\$/i, id.nome);
  }
});

test("foto de produto permitido casa com o catálogo e traz preço oficial", () => {
  const id = A.limparIdentificacaoFoto({ tipo: "produto", nome: "protetor solar" });
  assert.equal(id?.tipo, "produto");
  const r = A.responderFotoAtendente(id);
  assert.equal(r.intencao, "produto");
  assert.ok(r.produtos.length > 0, r.texto);
  const itens = carregarCatalogoCompleto().itens;
  for (const p of r.produtos) {
    const bruto = itens.find((i) => slugify(i.nome) === p.slug);
    assert.ok(bruto, p.nome);
    assert.equal(p.precoCentavos, Math.round(bruto.preco * 100), p.nome);
    assert.equal(p.precoFmt, formatBRL(bruto.preco), p.nome);
    assert.equal(A.ehItemMedicamento(bruto), false, p.nome);
    assert.ok(itemCestaDoAtendente(p));
  }
});

test("identificação inválida ou ilegível não inventa produto", () => {
  assert.equal(A.limparIdentificacaoFoto({ tipo: "remedio", nome: "x" }), null);
  const r = A.responderFotoAtendente({ tipo: "indefinido", nome: "" });
  assert.equal(r.produtos.length, 0);
  assert.doesNotMatch(r.texto, /R\$\s*\d/);
  assert.notEqual(r.intencao, "farmacia");
});

test("busca por foto no catalogo-busca não lista medicamento nem inventa preço", () => {
  const dip = A.buscarFotoNoCatalogo("dipirona");
  assert.equal(dip.permitidos.length, 0);
  assert.ok(dip.medicamentos > 0);
  const livre = A.buscarFotoNoCatalogo("protetor solar");
  assert.ok(livre.permitidos.length > 0);
  const itens = carregarCatalogoCompleto().itens;
  for (const p of livre.permitidos) {
    const bruto = itens.find((i) => slugify(i.nome) === p.slug);
    assert.ok(bruto, p.nome);
    assert.equal(A.ehItemMedicamento(bruto), false, p.nome);
    assert.equal(p.precoCentavos, Math.round(bruto.preco * 100), p.nome);
  }
});

test("UI tem Pôr na cesta, foto redimensionada no cliente, e não guarda a imagem", async () => {
  const ui = await ler("app/Atendente.tsx");
  assert.match(ui, /Pôr na cesta/);
  assert.match(ui, /Ver cesta/);
  assert.match(ui, /itemCestaDoAtendente/);
  assert.match(ui, /atualizarReserva/);
  assert.match(ui, /source: "atendente"/);
  assert.match(ui, /prepararImagem/);
  assert.match(ui, /\/api\/atendente\/foto/);
  assert.match(ui, /capture="environment"/);
  assert.match(ui, /map\(semFoto\)/);
  assert.doesNotMatch(ui, /window\.open|location\.href\s*=/);
  const rota = await ler("app/api/atendente/foto/route.ts");
  assert.match(rota, /MODELO_VISAO/);
  assert.match(rota, /@cf\/google\/gemma-4-26b-a4b-it|MODELO_VISAO/);
  assert.match(rota, /MODELO_GEMINI_VISAO/);
  assert.match(rota, /não é gravada|nao e gravada|não é gravada/i);
  assert.doesNotMatch(rota, /prepare\([^\)]*foto/i);
  assert.doesNotMatch(rota, /D1.*foto|put\(.*imagem/i);
  const nucleo = await ler("app/atendente-nucleo.ts");
  assert.match(nucleo, /PROMPT_FOTO_ATENDENTE/);
  assert.match(nucleo, /Nunca indique tratamento/);
  const cesta = await ler("app/Atendente.tsx");
  assert.doesNotMatch(cesta, /frete grátis|frete gratis|FRETE_GRATIS/i);
});
