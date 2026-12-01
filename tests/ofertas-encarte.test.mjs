import assert from "node:assert/strict";
import test from "node:test";
import {
  chaveDeOfertaVigente,
  ENCARTES_VALIDO_ATE,
  ENCARTES_VALIDO_DE,
  OFERTAS_HOME,
  ofertaHomeVigente,
  periodoOfertaAberto,
  precoPorOfertaVigente,
  textoLevePor,
} from "../app/shop/ofertas-config.ts";
import { promocoesQuantidadeEncarteVigentes } from "../app/promocao-quantidade-encarte.ts";
import { carregarCatalogoNacoes } from "../app/nacoes-unidas/produtos/catalogo.ts";
import { carregarRestritos } from "../app/nacoes-unidas/produtos/receita.ts";

const noDia = new Date("2026-11-27T12:00:00-03:00");
const vespera = new Date("2026-11-26T23:59:00-03:00");
const ultimoDia = new Date("2026-11-30T23:59:00-03:00");
const aposEncerramento = new Date("2026-12-01T00:00:00-03:00");

test("o encarte de Black Friday valeu de 27/11 a 30/11 e foi encerrado em 01/12", () => {
  assert.equal(ENCARTES_VALIDO_DE, "2026-11-27");
  assert.equal(ENCARTES_VALIDO_ATE, "2026-11-30");
  assert.equal(periodoOfertaAberto(ENCARTES_VALIDO_DE, ENCARTES_VALIDO_ATE, noDia), true);
  assert.equal(periodoOfertaAberto(ENCARTES_VALIDO_DE, ENCARTES_VALIDO_ATE, vespera), false);
  assert.equal(periodoOfertaAberto(ENCARTES_VALIDO_DE, ENCARTES_VALIDO_ATE, ultimoDia), true);
  assert.equal(periodoOfertaAberto(ENCARTES_VALIDO_DE, ENCARTES_VALIDO_ATE, aposEncerramento), false);
});

test("após o encerramento, Elseve e demais itens voltam ao preço normal do catálogo", () => {
  const elseve = OFERTAS_HOME.find((item) => item.nomeCatalogo === "OLEO ELSEVE EXTRAORDINARIO 100ML");
  assert.ok(elseve);
  assert.equal(elseve.precoAnteriorCentavos, 4990);
  assert.equal(elseve.precoPorCentavos, 2990);
  assert.equal(precoPorOfertaVigente(elseve.nomeCatalogo, noDia), 2990);
  assert.equal(precoPorOfertaVigente(elseve.nomeCatalogo, ultimoDia), 2990);
  assert.equal(precoPorOfertaVigente(elseve.nomeCatalogo, aposEncerramento), null);
  assert.equal(ofertaHomeVigente(elseve.nomeCatalogo, vespera), null);
  assert.equal(ofertaHomeVigente(elseve.nomeCatalogo, aposEncerramento), null);

  const elseveCatalogo = carregarCatalogoNacoes().itens.find(
    (item) => item.nome === "OLEO ELSEVE EXTRAORDINARIO 100ML",
  );
  assert.equal(elseveCatalogo?.preco, 49.9);

  const flexalginReceita = carregarRestritos().receita.find(
    (item) => item.nome === "FLEXALGIN CX 30CPR",
  );
  assert.equal(flexalginReceita?.preco, 15);
});

test("o leve 3 e a chave de oferta ficam encerrados após 30/11", () => {
  assert.equal(promocoesQuantidadeEncarteVigentes(noDia).length, 4);
  assert.equal(promocoesQuantidadeEncarteVigentes(ultimoDia).length, 4);
  assert.equal(promocoesQuantidadeEncarteVigentes(aposEncerramento).length, 0);
  assert.equal(chaveDeOfertaVigente(aposEncerramento), "sem-oferta");
  assert.ok(promocoesQuantidadeEncarteVigentes(noDia).some((item) => item.slug === "narix-0-5mg-fr-30ml-adulto"));
  assert.ok(promocoesQuantidadeEncarteVigentes(noDia).every((item) => item.faixas[0].quantidade === 3));
});

test("os medicamentos com receita do encarte entram na vitrine, com o leve 3 sóbrio e sem a Losartana Neo Química", () => {
  const flexalgin = OFERTAS_HOME.find((item) => item.nomeCatalogo === "FLEXALGIN CX 30CPR");
  const nimesulida = OFERTAS_HOME.find((item) => item.nomeCatalogo === "NIMESULIDA 100mg cx 12cpr GLOBO PHARMA");
  const losartanaTeuto = OFERTAS_HOME.find((item) => item.nomeCatalogo === "LOSARTANA 50mg cx 30cpr TEUTO");
  const strepsilsMel = OFERTAS_HOME.find((item) => item.nomeCatalogo === "STREPSILS 875MG CX 16 PAST MEL LIMAO");
  const nevralgex = OFERTAS_HOME.find((item) => item.nomeCatalogo === "NEVRALGEX CARTELA 10 CP");
  const narix = OFERTAS_HOME.find((item) => item.nomeCatalogo === "NARIX 0.5mg fr 30ML ADULTO");
  assert.ok(flexalgin && nimesulida && losartanaTeuto && strepsilsMel && nevralgex && narix);
  assert.equal(flexalgin.precoPorCentavos, 990);
  assert.equal(strepsilsMel.precoPorCentavos, 1990);
  assert.equal(nimesulida.precoPorCentavos, undefined);
  assert.equal(nimesulida.leveQuantidade, 3);
  assert.equal(nimesulida.levePrecoCentavos, 999);
  assert.equal(precoPorOfertaVigente(nimesulida.nomeCatalogo, noDia), null);
  assert.equal(textoLevePor(3, 999), "Leve 3 por R$ 9,99");
  assert.equal(textoLevePor(3, 894), "Leve 3 por R$ 8,94");
  assert.equal(OFERTAS_HOME.some((item) => /LOSARTANA/i.test(item.nomeCatalogo) && /NEO QUIMICA/i.test(item.nomeCatalogo)), false);

});
