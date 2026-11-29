import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  BOMBOM_MENSAGEM,
  BOMBOM_OFERTAS_LIMITE,
  BOMBOM_UTM,
  bombomPageUrl,
  bombomWhatsAppUrl,
  lojaParametroPublico,
  unitFromLojaParam,
} from "../app/bombom/loja-campanha.ts";
import { UNITS } from "../app/site-config.ts";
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

test("cada loja abre o WhatsApp certo com a mensagem pronta da campanha", () => {
  const esperado = {
    fatima: "5531987381786",
    nacoes: "5531987629909",
    itacolomi: "5531994936960",
  };
  for (const unit of UNITS) {
    const url = new URL(bombomWhatsAppUrl(unit));
    assert.equal(url.hostname, "wa.me");
    assert.equal(url.pathname, `/${esperado[unit.id]}`);
    assert.equal(url.searchParams.get("text"), BOMBOM_MENSAGEM);
    assert.equal(url.searchParams.get("utm_campaign"), "bombom");
  }
  assert.equal(BOMBOM_MENSAGEM, "Quero entrar nas ofertas");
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

test("a página /bombom é de campanha: noindex, fora do sitemap, sem pedido de avaliação", async () => {
  const [page, client, medicao, sitemap, sitemapDates] = await Promise.all([
    ler("app/bombom/page.tsx"),
    ler("app/bombom/BombomPageClient.tsx"),
    ler("app/bombom/BombomMedicao.tsx"),
    ler("app/sitemap.ts"),
    ler("app/sitemap-dates.ts"),
  ]);
  assert.match(page, /robots:\s*\{\s*index:\s*false/);
  assert.doesNotMatch(sitemap, /\/bombom/);
  assert.doesNotMatch(sitemapDates, /bombom/);
  assert.match(client, /Entrar nas ofertas do WhatsApp/);
  assert.match(client, /Um docinho pra adoçar seu dia/);
  assert.match(client, /Benefício da campanha \(ainda a confirmar\).*frete grátis/s);
  assert.match(client, /Ver todas as ofertas/);
  assert.match(client, /BOMBOM_OFERTAS_LIMITE/);
  assert.equal(BOMBOM_OFERTAS_LIMITE, 12);
  assert.doesNotMatch(client, /NotasGoogle|avaliar no Google|GOOGLE_REVIEWS/i);
  assert.match(client, /data-track-event="whatsapp_click"/);
  assert.match(client, /data-track-source="pagina_bombom"/);
  assert.match(medicao, /trackEvent\("bombom_view"/);
  assert.match(medicao, /link_location:\s*"pagina_bombom"/);
});
