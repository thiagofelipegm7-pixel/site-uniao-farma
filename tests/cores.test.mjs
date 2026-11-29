import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const ler = (a) => readFile(new URL(`../${a}`, import.meta.url), "utf8");

function luminanciaRelativa(hex) {
  const clean = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(hex1, hex2) {
  const l1 = luminanciaRelativa(hex1);
  const l2 = luminanciaRelativa(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const CORES_OFICIAIS_INLINE = new Set([
  "#000",
  "#000000",
  "#fff",
  "#ffffff",
  "#9fe3d6",
  "#b3261e",
  "#ffe600",
  "inherit",
  "transparent",
]);

const COMPONENTES_PUBLICOS_CRITICOS = [
  "app/HomePage.tsx",
  "app/pedir-agora/page.tsx",
  "app/receita/page.tsx",
  "app/receita/ConfiancaReceita.tsx",
  "app/receita-foto/LerReceita.tsx",
  "app/reserva/ReservaFluxo.tsx",
  "app/ofertas/OffersPageClient.tsx",
  "app/entrega-de-medicamentos-em-sabara/page.tsx",
  "app/entrega-de-medicamentos-em-sabara/ProvaEntrega.tsx",
  "app/entrega-de-medicamentos-em-sabara/EntregaBairro.tsx",
  "app/nacoes-unidas/produtos/[slug]/page.tsx",
  "app/nacoes-unidas/produtos/CatalogoLista.tsx",
  "app/institucional/page.tsx",
  "app/shop/ShopHeader.tsx",
  "app/shop/CheckoutRapido.tsx",
  "app/shop/CestaRetomada.tsx",
  "app/shop/RespostasCompra.tsx",
  "app/shop/PlanoBOfertas.tsx",
  "app/SiteFooter.tsx",
];

const TOKENS_LEGADOS_PROIBIDOS = /--uf-muted|--uf-paper|--uf-offer|--uf-green|--color-teal-/;

test("COR-01..COR-40: CORES.md documenta paleta, matriz AAA, exceções (EC-01/EC-02), contrato e travamento CI", async () => {
  const [cores, claude] = await Promise.all([ler("CORES.md"), ler("CLAUDE.md")]);
  for (const hex of ["#9FE3D6", "#FFFFFF", "#000000", "#B3261E", "#FFE600"]) {
    assert.ok(cores.includes(hex), `Falta cor oficial ${hex} em CORES.md`);
  }
  assert.match(cores, /COR-01/);
  assert.match(cores, /COR-37/);
  assert.match(cores, /COR-40/);
  assert.match(cores, /EC-01/);
  assert.match(cores, /--uf-muted/);
  assert.match(claude, /@CORES\.md/);
});

test("COR-40: matemática WCAG 2.2 confirma contraste AAA das combinações aprovadas e bloqueio das proibidas", () => {
  assert.equal(Math.round(contraste("#000000", "#FFFFFF") * 10) / 10, 21.0);
  assert.ok(contraste("#000000", "#9FE3D6") >= 14.4, "Preto sobre #9FE3D6 deve atingir >= 14,4:1");
  assert.ok(contraste("#000000", "#FFE600") >= 16.5, "Preto sobre #FFE600 deve atingir >= 16,5:1");
  const erro = contraste("#B3261E", "#FFFFFF");
  assert.ok(erro >= 6.5 && erro < 7.0, "#B3261E sobre branco fica entre AA e AAA (não usar em texto corrido AAA)");
  assert.ok(contraste("#FFFFFF", "#9FE3D6") < 2.0, "Branco sobre #9FE3D6 é matematicamente ilegível");
  assert.ok(contraste("#FFFFFF", "#FFE600") < 2.0, "Branco sobre #FFE600 é matematicamente ilegível");
});

test("COR-11/COR-31/COR-33/COR-36: base-direcao.css garante disabled sem cinza, foto branca, foco visível e forced-colors", async () => {
  const base = await ler("app/base-direcao.css");
  assert.match(base, /:disabled[\s\S]*border:\s*2px dashed #000000 !important/);
  assert.match(base, /:disabled[\s\S]*opacity:\s*1 !important/);
  assert.match(base, /\.pv-foto[\s\S]*background:\s*#ffffff !important/);
  assert.match(base, /:focus-visible[\s\S]*outline:\s*3px solid #000000 !important/);
  assert.match(base, /@media \(forced-colors: active\)/);
});

test("COR-01/COR-10/COR-38/COR-40: 19 arquivos públicos críticos sem cor inline fora da paleta, sem opacity < 1 e sem tokens legados", async () => {
  assert.equal(COMPONENTES_PUBLICOS_CRITICOS.length, 19);
  for (const caminho of COMPONENTES_PUBLICOS_CRITICOS) {
    const src = await ler(caminho);
    assert.doesNotMatch(src, TOKENS_LEGADOS_PROIBIDOS, `${caminho} referencia token legado proibido`);
    const estilos = src.match(/style=\{\{[\s\S]*?\}\}/g) || [];
    for (const bloco of estilos) {
      for (const m of bloco.matchAll(/(?:color|background|backgroundColor)\s*:\s*["']([^"']+)["']/gi)) {
        const valor = m[1].trim().toLowerCase();
        assert.ok(
          CORES_OFICIAIS_INLINE.has(valor),
          `${caminho} usa cor inline fora da paleta oficial: ${m[1]}`,
        );
      }
      for (const m of bloco.matchAll(/opacity\s*:\s*([0-9.]+)/gi)) {
        const op = Number(m[1]);
        assert.ok(op >= 1, `${caminho} usa opacity < 1 (${m[1]}), violando COR-38`);
      }
    }
  }
});

test("COR-28: CRM mantém alerta real de SLA e foco visível", async () => {
  const crmCss = await ler("app/interno/crm/crm.css");
  assert.match(crmCss, /button\.crm-stat\.is-alert/);
  assert.match(crmCss, /:focus-visible/);
});
