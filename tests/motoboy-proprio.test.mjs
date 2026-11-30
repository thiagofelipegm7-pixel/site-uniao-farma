import assert from "node:assert/strict";
import test from "node:test";
import {
  agruparParadasPorBairro,
  linkRotaGoogleMaps,
  linkWhatsappMotoboy,
  paradaDePreVendaPronta,
  resumoAcertoLote,
} from "../app/motoboy-proprio.ts";

test("resumoAcertoLote soma maquininha, dinheiro, pix, troco e entregas", () => {
  const resumo = resumoAcertoLote([
    {
      codigo: "A101",
      cliente: "Maria",
      endereco: "Rua X, 10",
      bairro: "Nações Unidas",
      formaCobranca: "maquininha",
      valorCobrarCentavos: 4590,
      trocoParaCentavos: 0,
      entregue: true,
    },
    {
      codigo: "A102",
      cliente: "João",
      endereco: "Rua Y, 20",
      bairro: "Itacolomi",
      formaCobranca: "dinheiro",
      valorCobrarCentavos: 3200,
      trocoParaCentavos: 5000,
      entregue: false,
    },
    {
      codigo: "A103",
      cliente: "Ana",
      endereco: "Rua Z, 30",
      bairro: "Nações Unidas",
      formaCobranca: "pix_entrega",
      valorCobrarCentavos: 2500,
      trocoParaCentavos: 0,
      entregue: false,
    },
  ]);

  assert.equal(resumo.totalParadas, 3);
  assert.equal(resumo.entregues, 1);
  assert.equal(resumo.pendentes, 2);
  assert.equal(resumo.precisaMaquininha, true);
  assert.equal(resumo.cobrarMaquininhaCentavos, 4590);
  assert.equal(resumo.cobrarDinheiroCentavos, 3200);
  assert.equal(resumo.levarTrocoCentavos, 1800);
  assert.equal(resumo.cobrarPixCentavos, 2500);
});

test("agruparParadasPorBairro ordena por quantidade decrescente", () => {
  const grupos = agruparParadasPorBairro([
    { bairro: "Itacolomi" },
    { bairro: "Nações Unidas" },
    { bairro: "Nações Unidas" },
  ]);
  assert.deepEqual(grupos, [
    { bairro: "Nações Unidas", quantidade: 2 },
    { bairro: "Itacolomi", quantidade: 1 },
  ]);
});

test("linkRotaGoogleMaps e linkWhatsappMotoboy incluem paradas e telefone normalizado", () => {
  const paradas = [
    {
      codigo: "B201",
      cliente: "Carlos",
      endereco: "Rua A, 15",
      bairro: "Nações Unidas",
      formaCobranca: "dinheiro",
      valorCobrarCentavos: 2000,
      trocoParaCentavos: 5000,
      entregue: false,
    },
    {
      codigo: "B202",
      cliente: "Paula",
      endereco: "Rua B, 40",
      bairro: "Valparaíso",
      formaCobranca: "pago",
      valorCobrarCentavos: 0,
      trocoParaCentavos: 0,
      entregue: false,
    },
  ];
  const mapa = linkRotaGoogleMaps(paradas);
  assert.ok(mapa.startsWith("https://www.google.com/maps/dir/?"));
  assert.ok(mapa.includes("Rua+A%2C+15"));
  assert.ok(mapa.includes("Rua+B%2C+40"));

  const whats = linkWhatsappMotoboy("(31) 98877-6655", {
    motoboyNome: "Pedro",
    bairroGrupo: "Nações Unidas",
    paradas,
  });
  assert.ok(whats.startsWith("https://wa.me/5531988776655?text="));
  assert.ok(decodeURIComponent(whats).includes("#B201"));
  assert.ok(decodeURIComponent(whats).includes("Levar troco:"));
});

test("paradaDePreVendaPronta converte pedido pronto da separação em parada de lote", () => {
  const parada = paradaDePreVendaPronta(
    { id: "11111111-1111-4111-8111-111111111111", codigo: "UF99", totalCentavos: 6450 },
    "Nações Unidas",
  );
  assert.equal(parada.preVendaId, "11111111-1111-4111-8111-111111111111");
  assert.equal(parada.codigo, "UF99");
  assert.equal(parada.bairro, "Nações Unidas");
  assert.equal(parada.formaCobranca, "maquininha");
  assert.equal(parada.valorCobrarCentavos, 6450);
  assert.equal(parada.entregue, false);
});
