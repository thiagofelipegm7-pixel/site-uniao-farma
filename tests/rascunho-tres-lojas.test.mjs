import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { UNITS } from "../app/site-config.ts";
import { carregarProdutosRascunho, ehExemplo, lojaSugerida, rotuloStatus, statusNaLoja } from "../app/rascunho/tres-lojas/disponibilidade.ts";
import {
  ESTOQUE_EXEMPLO,
  ESTOQUE_EXEMPLO_AVISO,
  RASCUNHO_LOJA_STORAGE_KEY,
  SLUGS_RASCUNHO,
  lojaDoBairro,
} from "../app/rascunho/tres-lojas/estoque-exemplo.ts";

const ler = (arquivo) => readFile(new URL(`../${arquivo}`, import.meta.url), "utf8");

test("o rascunho das 3 lojas usa estoque real da Nações e dados de exemplo nas outras", () => {
  const produtos = carregarProdutosRascunho();
  assert.ok(produtos.length >= 8, "carrega produtos reais do catálogo da Nações");
  const carmed = produtos.find((p) => p.slug === "carmed-cereja-10-g");
  assert.ok(carmed);
  assert.equal(statusNaLoja(carmed, "nacoes"), "disponivel");
  assert.equal(ehExemplo("nacoes"), false);
  assert.equal(ehExemplo("fatima"), true);
  assert.equal(statusNaLoja(carmed, "fatima"), ESTOQUE_EXEMPLO.fatima[carmed.slug]);
  assert.equal(rotuloStatus("disponivel", "nacoes"), "Disponível na Nações");
  assert.equal(rotuloStatus("consultar", "fatima"), "Consultar na Fátima");
  assert.equal(ESTOQUE_EXEMPLO_AVISO, "dados de exemplo");
  const aptamil = produtos.find((p) => p.slug === "aptamil-1-800-g");
  assert.ok(aptamil);
  assert.equal(statusNaLoja(aptamil, "fatima"), "indisponivel");
  assert.equal(lojaSugerida(aptamil, "fatima"), "nacoes");
  assert.equal(lojaDoBairro("Jardim Vitória"), "fatima");
  assert.equal(lojaDoBairro("General Carneiro"), "nacoes");
  assert.equal(SLUGS_RASCUNHO.length, 10);
});

test("o rascunho lembra a loja, manda o pedido ao WhatsApp escolhido e não entra no site público", async () => {
  const [seletor, exemplo, vitrine, layout, sitemap] = await Promise.all([
    ler("app/rascunho/tres-lojas/usarLojaRascunho.ts"),
    ler("app/rascunho/tres-lojas/estoque-exemplo.ts"),
    ler("app/rascunho/tres-lojas/RascunhoVitrine.tsx"),
    ler("app/rascunho/tres-lojas/layout.tsx"),
    ler("app/sitemap.ts"),
  ]);
  assert.match(seletor, /RASCUNHO_LOJA_STORAGE_KEY/);
  assert.match(seletor, /localStorage/);
  assert.match(exemplo, new RegExp(`"${RASCUNHO_LOJA_STORAGE_KEY}"`));
  assert.match(vitrine, /buildWhatsAppUrl\(unit/);
  assert.match(layout, /robots: \{ index: false, follow: false \}/);
  assert.doesNotMatch(sitemap, /rascunho\/tres-lojas/);
  const fatima = UNITS.find((u) => u.id === "fatima");
  const nacoes = UNITS.find((u) => u.id === "nacoes");
  assert.notEqual(fatima.whatsappDigits, nacoes.whatsappDigits);
});
