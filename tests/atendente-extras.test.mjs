import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const E = await import("../app/atendente-extras.ts");
const A = await import("../app/atendente-nucleo.ts");
const { itemCestaDoAtendente } = await import("../app/atendente-cesta.ts");
const { carregarCatalogoCompleto, formatBRL, slugify } = await import("../app/nacoes-unidas/produtos/catalogo.ts");

const ler = (a) => readFile(new URL(`../${a}`, import.meta.url), "utf8");

function livreEsgotado() {
  const item = carregarCatalogoCompleto().itens.find((i) => i.esgotado === true && !A.ehItemMedicamento(i) && /carefree|always|intimus/i.test(i.nome));
  if (!item) throw new Error("sem item esgotado permitido");
  return item;
}

function protetor() {
  const r = A.buscarNoCatalogo("protetor solar", 4);
  if (!r.permitidos.length) throw new Error("sem protetor");
  return r.permitidos[0];
}

test("Avise-me: produto esgotado permitido aceita nome, WhatsApp e consentimento", () => {
  const item = livreEsgotado();
  const r = E.validarPedidoAviseMe({
    slug: slugify(item.nome),
    nomeCliente: "Ana Silva",
    whatsapp: "(31) 98678-9703",
    consentido: true,
  });
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.valor.whatsapp, "31986789703");
    assert.equal(r.valor.produto, item.nome);
    assert.equal(r.valor.nome, "Ana Silva");
  }
  assert.equal(E.validarPedidoAviseMe({ slug: slugify(item.nome), nomeCliente: "Ana", whatsapp: "31986789703", consentido: false }).ok, false);
});

test("Avise-me: medicamento, MIP e item disponível nunca entram", () => {
  const dip = carregarCatalogoCompleto().itens.find((i) => /dipirona/i.test(i.nome) && i.categoria === "Medicamentos");
  assert.ok(dip);
  const recusa = E.validarPedidoAviseMe({
    slug: slugify(dip.nome),
    nomeCliente: "Ana Silva",
    whatsapp: "31999999999",
    consentido: true,
  });
  assert.equal(recusa.ok, false);
  if (!recusa.ok) assert.equal(recusa.erro, "medicamento");
  const prot = protetor();
  const item = carregarCatalogoCompleto().itens.find((i) => slugify(i.nome) === prot.slug);
  if (item && item.esgotado !== true) {
    const r = E.validarPedidoAviseMe({ slug: prot.slug, nomeCliente: "Ana", whatsapp: "31999999999", consentido: true });
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.erro, "disponivel");
  }
});

test("complemento: protetor sugere hidratante do catálogo, nunca remédio e nunca preço inventado", () => {
  const prot = protetor();
  const comps = E.sugerirComplementos(prot.slug, 2);
  assert.ok(comps.length >= 1, "deveria sugerir hidratante");
  assert.ok(comps.length <= 2);
  const itens = carregarCatalogoCompleto().itens;
  for (const p of comps) {
    const bruto = itens.find((i) => slugify(i.nome) === p.slug);
    assert.ok(bruto, p.nome);
    assert.equal(A.ehItemMedicamento(bruto), false, p.nome);
    assert.equal(p.precoCentavos, Math.round(bruto.preco * 100), p.nome);
    assert.equal(p.precoFmt, formatBRL(bruto.preco), p.nome);
    assert.notEqual(p.slug, prot.slug);
    assert.ok(itemCestaDoAtendente(p));
  }
});

test("complemento: medicamento não gera sugestão", () => {
  const dip = carregarCatalogoCompleto().itens.find((i) => /dipirona/i.test(i.nome) && i.categoria === "Medicamentos");
  assert.ok(dip);
  assert.deepEqual(E.sugerirComplementos(slugify(dip.nome), 2), []);
});

test("temas: intenção e 'não encontrado' são fechados, sem o texto da pergunta", () => {
  const prot = A.responderAtendente({ mensagens: [{ papel: "usuario", texto: "tem protetor solar?" }] });
  const temas = E.temasDaResposta(prot, "tem protetor solar?");
  assert.ok(temas.includes("produto"));
  assert.ok(temas.includes("cat_dermocosmeticos"));
  assert.ok(!temas.includes("tem protetor solar?"));
  const far = A.responderAtendente({ mensagens: [{ papel: "usuario", texto: "remedio pra dor" }] });
  assert.deepEqual(E.temasDaResposta(far, "remedio pra dor"), ["farmacia"]);
  const vazio = A.responderAtendente({ mensagens: [{ papel: "usuario", texto: "tem zirconioespacial xyzzy 999?" }] });
  const temasVazio = E.temasDaResposta(vazio, "tem zirconioespacial xyzzy 999?");
  assert.ok(temasVazio.includes("produto_nao_encontrado"));
  assert.ok(temasVazio.includes("nao_encontrado_outro"));
  assert.ok(!temasVazio.some((t) => /zirconio/i.test(t)));
  for (const t of [...temas, ...temasVazio, "farmacia"]) assert.equal(E.TEMAS_PERMITIDOS.has(t), true, t);
});

test("UI: avise-me, complemento, voz no navegador e painel sem wa.me automático", async () => {
  const ui = await ler("app/Atendente.tsx");
  assert.match(ui, /AtendenteAviseMe/);
  assert.match(ui, /Que tal levar também\?/);
  assert.match(ui, /BotaoVoz/);
  assert.match(ui, /contexto="atendente"/);
  assert.doesNotMatch(ui, /FormData|audio\/|mediaRecorder|MediaRecorder/);
  const avise = await ler("app/AtendenteAviseMe.tsx");
  assert.match(avise, /Avise-me quando chegar/);
  assert.match(avise, /TEXTO_CONSENTIMENTO_AVISE/);
  assert.match(avise, /\/api\/atendente\/avise/);
  assert.doesNotMatch(avise, /wa\.me/);
  const voz = await ler("app/shop/BotaoVoz.tsx");
  assert.match(voz, /pt-BR/);
  assert.match(voz, /construtorDeVoz/);
  const painel = await ler("app/components/PainelAtendenteSite.tsx");
  assert.match(painel, /O que perguntam/);
  assert.match(painel, /Avise-me quando chegar/);
  assert.doesNotMatch(painel, /wa\.me|window\.open|href=\{`https:\/\/wa/);
  const rota = await ler("app/api/atendente/avise/route.ts");
  assert.match(rota, /validarPedidoAviseMe/);
  assert.match(rota, /0002_avise_me/);
  assert.doesNotMatch(rota, /CREATE TABLE IF NOT EXISTS avise_me/);
  const interno = await ler("app/api/interno/atendente/route.ts");
  assert.doesNotMatch(interno, /wa\.me|buildWhatsAppUrl/);
  const migra = await ler("drizzle/0002_avise_me.sql");
  assert.match(migra, /CREATE TABLE IF NOT EXISTS `avise_me`/);
  const temas = await ler("drizzle/0003_atendente_temas.sql");
  assert.match(temas, /CREATE TABLE IF NOT EXISTS `atendente_temas`/);
});
