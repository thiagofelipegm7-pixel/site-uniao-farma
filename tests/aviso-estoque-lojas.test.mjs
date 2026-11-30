import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { UNITS } from "../app/site-config.ts";

const ler = (arquivo) => readFile(new URL(`../${arquivo}`, import.meta.url), "utf8");

test("o aviso de estoque é o combinado e aponta o WhatsApp da loja", async () => {
  const aviso = await ler("app/AvisoEstoqueLoja.tsx");
  assert.match(aviso, /Estamos trabalhando para trazer o estoque desta loja para o site/);
  assert.match(aviso, /peça pelo WhatsApp da loja que a gente confere pra você/);
  assert.match(aviso, /buildWhatsAppUrl\(unit/);
  assert.match(aviso, /Falar no WhatsApp da loja/);
  assert.match(aviso, /data-track-source="aviso_estoque_loja"/);
});

test("Fátima e Itacolomi mostram o aviso; a Nações Unidas não", async () => {
  const pagina = await ler("app/NeighborhoodPage.tsx");
  assert.match(pagina, /institucional \? <AvisoEstoqueLoja unit=\{unit\} \/> : null/);
  const fatima = UNITS.find((u) => u.id === "fatima");
  const itacolomi = UNITS.find((u) => u.id === "itacolomi");
  const nacoes = UNITS.find((u) => u.id === "nacoes");
  assert.ok(fatima?.whatsappDigits);
  assert.ok(itacolomi?.whatsappDigits);
  assert.notEqual(fatima.whatsappDigits, nacoes.whatsappDigits);
  assert.notEqual(itacolomi.whatsappDigits, nacoes.whatsappDigits);
});
