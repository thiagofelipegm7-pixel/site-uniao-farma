import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  AVISO_ESTOQUE_PAINEL,
  LOJAS_PAINEL,
  LOJAS_PAINEL_COM_ESTOQUE,
  PAINEL_LOJA_STORAGE_KEY,
  lojaPainelTemEstoque,
  lojaPainelValida,
  rotaPainelPrecisaEstoque,
  rotuloCurtoLojaPainel,
  rotuloLojaPainel,
} from "../app/interno/loja-painel.ts";

test("seletor do painel: as três lojas, só a Nações tem estoque, e o aviso não inventa número", () => {
  assert.deepEqual(LOJAS_PAINEL, ["fatima", "nacoes", "itacolomi"]);
  assert.deepEqual([...LOJAS_PAINEL_COM_ESTOQUE], ["nacoes"]);
  assert.equal(rotuloLojaPainel("fatima"), "Fátima");
  assert.equal(rotuloLojaPainel("nacoes"), "Nações Unidas");
  assert.equal(rotuloLojaPainel("itacolomi"), "Itacolomi");
  assert.equal(rotuloCurtoLojaPainel("fatima"), "Fátima");
  assert.equal(rotuloCurtoLojaPainel("nacoes"), "Nações");
  assert.equal(rotuloCurtoLojaPainel("itacolomi"), "Itacolomi");
  assert.equal(lojaPainelTemEstoque("nacoes"), true);
  assert.equal(lojaPainelTemEstoque("fatima"), false);
  assert.equal(lojaPainelTemEstoque("itacolomi"), false);
  assert.equal(lojaPainelValida("nacoes"), "nacoes");
  assert.equal(lojaPainelValida("itacolomi"), "itacolomi");
  assert.equal(lojaPainelValida("outra"), null);
  assert.equal(lojaPainelValida(""), null);
  assert.equal(AVISO_ESTOQUE_PAINEL, "Estoque desta loja ainda não está integrado");
  assert.equal(PAINEL_LOJA_STORAGE_KEY, "painel-loja");
  assert.equal(rotaPainelPrecisaEstoque("/interno/estoque"), true);
  assert.equal(rotaPainelPrecisaEstoque("/interno/fotos"), true);
  assert.equal(rotaPainelPrecisaEstoque("/interno/vendas"), true);
  assert.equal(rotaPainelPrecisaEstoque("/interno/entregas"), true);
  assert.equal(rotaPainelPrecisaEstoque("/interno"), false);
  assert.equal(rotaPainelPrecisaEstoque("/interno/publicidade"), false);
  assert.equal(rotaPainelPrecisaEstoque("/interno/entrar"), false);
});

test("seletor do painel: fica na barra lateral, lembra a loja e não mexe na autenticação", async () => {
  const [layout, seletor, hook, nav, inicio, corpo, aviso, css, middleware, auth] = await Promise.all([
    readFile(new URL("../app/interno/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/interno/SeletorLojaPainel.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/interno/usarLojaPainel.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/components/NavInterna.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/components/PainelInicio.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/interno/CorpoPainelLoja.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/interno/AvisoEstoquePainel.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/interno/seletor-loja-painel.css", import.meta.url), "utf8"),
    readFile(new URL("../middleware.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/staff-auth.ts", import.meta.url), "utf8"),
  ]);

  assert.match(layout, /LojaPainelProvider/);
  assert.match(layout, /<NavInterna \/>/);
  assert.match(layout, /<CorpoPainelLoja>/);
  assert.match(nav, /nav-interna-topo/);
  assert.match(nav, /nav-interna-marca-bloco/);
  assert.match(nav, /<SeletorLojaPainel \/>/);
  assert.doesNotMatch(nav, /<small>/);
  assert.doesNotMatch(corpo, /SeletorLojaPainel/);
  assert.doesNotMatch(seletor, /Loja do painel/);
  assert.match(seletor, /aria-haspopup="menu"/);
  assert.match(seletor, /aria-expanded/);
  assert.match(seletor, /role="menu"/);
  assert.match(seletor, /rotuloCurtoLojaPainel/);
  assert.match(seletor, /title=\{pronta \? completo : undefined\}/);
  assert.match(seletor, /Trocar loja: \$\{completo\}/);
  assert.match(seletor, /data-loja-painel/);
  assert.match(seletor, /rotuloLojaPainel\(id\)/);
  assert.match(seletor, /\/interno\/entrar/);
  assert.match(css, /nav-interna-marca-bloco/);
  assert.match(css, /align-items: end/);
  assert.match(css, /grid-template-columns/);
  assert.match(css, /grid-column: 2/);
  assert.match(css, /seletor-loja-painel-chip/);
  assert.match(css, /position: fixed/);
  assert.match(seletor, /atualizarPosicaoMenu/);
  assert.doesNotMatch(css, /seletor-loja-painel-opcoes/);
  assert.match(nav, /União Farma Drogaria e Perfumaria/);
  const fotosCss = await readFile(new URL("../app/components/painel-fotos.css", import.meta.url), "utf8");
  assert.match(fotosCss, /Drogaria e Perfumaria/);
  assert.doesNotMatch(fotosCss, /html body \.nav-interna \.marca-uf-pe \{ display: none !important; \}/);
  assert.match(hook, /PAINEL_LOJA_STORAGE_KEY/);
  assert.match(hook, /localStorage/);
  assert.match(hook, /useSyncExternalStore/);
  assert.match(hook, /addEventListener\("storage"/);
  assert.match(hook, /PAINEL_LOJA_EVENTO/);
  assert.match(hook, /pronta/);
  assert.match(hook, /lojaPainelValida/);
  assert.match(seletor, /ArrowDown/);
  assert.match(seletor, /ArrowUp/);
  assert.match(seletor, /Escape/);
  assert.match(seletor, /chip\.current\?\.focus/);
  assert.match(seletor, /data-loja-painel-atual/);
  assert.match(seletor, /data-loja-painel-pronta/);
  assert.match(css, /outline: 3px solid #14736b/);
  assert.match(layout, /painel-inicio\.css/);
  assert.doesNotMatch(nav, /painel-inicio\.css/);
  assert.match(inicio, /temEstoque/);
  assert.match(inicio, /pronta/);
  assert.match(inicio, /AvisoEstoquePainel/);
  assert.match(inicio, /buildWhatsAppUrl/);
  assert.match(corpo, /rotaPainelPrecisaEstoque/);
  assert.match(corpo, /pronta/);
  assert.match(corpo, /data-loja-painel-pendente/);
  assert.match(corpo, /AvisoEstoquePainel/);
  assert.match(aviso, /AVISO_ESTOQUE_PAINEL/);
  assert.doesNotMatch(aviso, /\d+\s*(unidades|itens|produtos)/i);
  assert.match(middleware, /STAFF_COOKIE/);
  assert.match(middleware, /\/interno\/entrar/);
  assert.match(auth, /createStaffSession/);
  assert.match(auth, /__Host-uf_staff/);
});

test("valores inválidos no armazenamento caem na Nações, e o aviso cobre as telas com estoque", () => {
  assert.equal(lojaPainelValida("nacoes"), "nacoes");
  assert.equal(lojaPainelValida("fatima"), "fatima");
  assert.equal(lojaPainelValida("ITACOLOMI"), null);
  assert.equal(lojaPainelValida("null"), null);
  assert.equal(lojaPainelValida("undefined"), null);
  assert.equal(lojaPainelValida("  nacoes  "), null);
  for (const rota of ["/interno/fotos", "/interno/catalogo", "/interno/estoque", "/interno/revisao", "/interno/vendas", "/interno/crm", "/interno/entregas", "/interno/metricas", "/interno/pedidos", "/interno/pre-vendas", "/interno/cestas", "/interno/recompra"]) {
    assert.equal(rotaPainelPrecisaEstoque(rota), true, rota);
  }
  for (const rota of ["/interno", "/interno/publicidade", "/interno/erros", "/interno/entrar", "/interno/avaliacoes"]) {
    assert.equal(rotaPainelPrecisaEstoque(rota), false, rota);
  }
});
