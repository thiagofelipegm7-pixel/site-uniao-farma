import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  BOMBOM_GRUPO_URL,
  BOMBOM_OFERTAS_LIMITE,
  BOMBOM_UTM,
  bombomPageUrl,
  lojaParametroPublico,
  unitFromLojaParam,
} from "../app/bombom/loja-campanha.ts";
import { OFFERS_GROUP_URL } from "../app/site-config.ts";
import { semParametrosReservadosGa4 } from "../app/analytics.ts";

const ler = (arquivo) => readFile(new URL(`../${arquivo}`, import.meta.url), "utf8");

test("o parâmetro loja entende os três nomes da campanha e aliases do site", () => {
  assert.equal(unitFromLojaParam("fatima")?.id, "fatima");
  assert.equal(unitFromLojaParam("nacoes-unidas")?.id, "nacoes");
  assert.equal(unitFromLojaParam("nacoes")?.id, "nacoes");
  assert.equal(unitFromLojaParam("itacolomi")?.id, "itacolomi");
  assert.equal(unitFromLojaParam(undefined), null);
  assert.equal(unitFromLojaParam("loja-inventada"), null);
  assert.equal(lojaParametroPublico("nacoes"), "nacoes-unidas");
});

test("o botão da campanha aponta para o grupo de ofertas do WhatsApp", () => {
  assert.equal(BOMBOM_GRUPO_URL, OFFERS_GROUP_URL);
  assert.match(BOMBOM_GRUPO_URL, /^https:\/\/chat\.whatsapp\.com\//);
});

test("a URL do QR leva à página do cartão com loja e UTM da campanha", () => {
  const url = new URL(bombomPageUrl("nacoes"));
  assert.equal(url.pathname, "/bombom");
  assert.equal(url.searchParams.get("loja"), "nacoes-unidas");
  assert.equal(url.searchParams.get("utm_source"), BOMBOM_UTM.utm_source);
  assert.equal(url.searchParams.get("utm_medium"), BOMBOM_UTM.utm_medium);
  assert.equal(url.searchParams.get("utm_campaign"), BOMBOM_UTM.utm_campaign);
  assert.match(url.origin, /uniofarmasabar/);
});

test("a visita da página manda loja e UTM com prefixo link_, sem nomes reservados do GA4", () => {
  const limpos = semParametrosReservadosGa4({
    store: "nacoes_unidas",
    source: "cartao_entrega",
    medium: "impresso",
    campaign: "bombom",
    link_location: "pagina_bombom",
  });
  assert.equal(limpos.store, "nacoes_unidas");
  assert.equal(limpos.link_source, "cartao_entrega");
  assert.equal(limpos.link_medium, "impresso");
  assert.equal(limpos.link_campaign, "bombom");
  assert.equal(limpos.source, undefined);
  assert.equal(limpos.medium, undefined);
  assert.equal(limpos.campaign, undefined);
});

test("a página /bombom é de campanha: CTA no topo e fixo, noindex, sem benefício e sem pedido de avaliação", async () => {
  const [page, client, medicao, sitemap, sitemapDates, css] = await Promise.all([
    ler("app/bombom/page.tsx"),
    ler("app/bombom/BombomPageClient.tsx"),
    ler("app/bombom/BombomMedicao.tsx"),
    ler("app/sitemap.ts"),
    ler("app/sitemap-dates.ts"),
    ler("app/bombom/bombom.css"),
  ]);
  const campanha = `${page}\n${client}`;
  assert.match(page, /robots:\s*\{\s*index:\s*false/);
  assert.doesNotMatch(sitemap, /\/bombom/);
  assert.doesNotMatch(sitemapDates, /bombom/);
  assert.match(client, /Entrar no grupo de ofertas do WhatsApp/);
  assert.match(client, /Obrigado pela compra!/);
  assert.match(client, /ofertas que só saem por lá/);
  assert.match(client, /Só 1 a 3 ofertas por dia, sem spam/);
  assert.match(client, /sair do grupo quando quiser/);
  assert.match(client, /Grupo oficial da União Farma Sabará/);
  assert.match(client, /BOMBOM_GRUPO_URL/);
  assert.match(client, /Um gostinho do que sai no grupo/);
  assert.match(client, /Ver todas as ofertas/);
  assert.match(client, /BOMBOM_OFERTAS_LIMITE/);
  assert.equal(BOMBOM_OFERTAS_LIMITE, 6);
  assert.match(client, /data-track-position=\{posicao\}/);
  assert.match(client, /posicao === "topo" \? "cta_topo" : "cta_fixo"/);
  assert.match(client, /posicao="topo"/);
  assert.match(client, /posicao="fixo"/);
  assert.match(client, /IntersectionObserver/);
  assert.match(client, /is-visivel/);
  assert.match(client, /setVisivel\(!entrada.isIntersecting\)/);
  assert.doesNotMatch(client, /ContentSiteHeader|ShopHeader/);
  assert.doesNotMatch(campanha, /benefício|beneficio|frete grátis|frete gratis|placeholder/i);
  assert.doesNotMatch(client, /NotasGoogle|avaliar no Google|GOOGLE_REVIEWS|membros|vizinhos de Sabará já estão/i);
  assert.match(client, /data-track-event="offers_group_click"/);
  assert.match(client, /data-track-source="pagina_bombom"/);
  assert.match(medicao, /trackEvent\("bombom_view"/);
  assert.match(medicao, /link_location:\s*"pagina_bombom"/);
  assert.doesNotMatch(css, /100dvh|100vh|min-height:\s*calc\(/);
  assert.match(css, /content:\s*"✓"/);
  assert.match(css, /bombom-confianca li::before/);
  assert.match(css, /\.bombom-cta-fixo\.is-visivel/);
});
