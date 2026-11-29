import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const ler = (a) => readFile(new URL(`../${a}`, import.meta.url), "utf8");

test("COR-01..COR-35: CORES.md documenta paleta, matriz AAA e gatilhos mentais e está indexado em CLAUDE.md", async () => {
  const [cores, claude] = await Promise.all([ler("CORES.md"), ler("CLAUDE.md")]);
  for (const hex of ["#9FE3D6", "#FFFFFF", "#000000", "#B3261E", "#FFE600"]) {
    assert.ok(cores.includes(hex), `Falta cor oficial ${hex} em CORES.md`);
  }
  assert.match(cores, /COR-01/);
  assert.match(cores, /COR-35/);
  assert.match(claude, /@CORES\.md/);
});

test("COR-11/COR-31/COR-33: base-direcao.css garante disabled sem cinza, foto branca e foco visível", async () => {
  const base = await ler("app/base-direcao.css");
  assert.match(base, /:disabled[\s\S]*border:\s*2px dashed #000000 !important/);
  assert.match(base, /:disabled[\s\S]*opacity:\s*1 !important/);
  assert.match(base, /\.pv-foto[\s\S]*background:\s*#ffffff !important/);
  assert.match(base, /:focus-visible[\s\S]*outline:\s*3px solid #000000 !important/);
});

test("COR-28: CRM mantém alerta real de SLA e foco visível", async () => {
  const crmCss = await ler("app/interno/crm/crm.css");
  assert.match(crmCss, /button\.crm-stat\.is-alert/);
  assert.match(crmCss, /:focus-visible/);
});
