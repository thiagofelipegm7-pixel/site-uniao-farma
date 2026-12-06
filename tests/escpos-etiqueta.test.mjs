import test from "node:test";
import assert from "node:assert/strict";
import {
  bytesParaBase64,
  gerarEscPosEtiquetaSacola,
  gerarEscPosRomaneioMotoboy,
  gerarHtmlRomaneioMotoboy,
  quebrarLinhasEscPos,
  resumirLoteMotoboy,
  textoEscPosSeguro,
} from "../app/escpos-etiqueta.ts";

test("textoEscPosSeguro remove acentos e caracteres fora do ASCII imprimível", () => {
  assert.equal(textoEscPosSeguro("Nações Unidas — 2× Dipirona 1g · Sabará"), "Nacoes Unidas - 2x Dipirona 1g - Sabara");
});

test("quebrarLinhasEscPos quebra linhas longas em até 42 colunas", () => {
  const linhas = quebrarLinhasEscPos("Rua Inglaterra numero 162 apartamento 304 bloco B bairro Nacoes Unidas Sabara MG", 42);
  assert.ok(linhas.length >= 2);
  for (const l of linhas) {
    assert.ok(l.length <= 42, `Linha excedeu 42 cols: ${l}`);
  }
});

test("gerarEscPosEtiquetaSacola gera ESC @, alertas, QR Code nativo e corte parcial", () => {
  const bytes = gerarEscPosEtiquetaSacola({
    codigo: "AB1234",
    unidade: "nacoes",
    modo: "casa",
    criadoEm: "2026-12-06T15:00:00.000Z",
    totalCentavos: 4680,
    responsavel: "Ana",
    cliente: {
      nome: "Maria José",
      telefone: "5531999998888",
      endereco: "Rua Inglaterra, 162, Nações Unidas",
    },
    itens: [
      { nome: "Dipirona 1g", quantidade: 2, estado: "separado" },
      { nome: "Item em falta", quantidade: 1, estado: "indisponivel" },
    ],
    opcoes: {
      maquininha: false,
      troco: true,
      receita: true,
      geladeira: false,
      observacao: "Levar troco: R$ 53,20",
      pagamento: "dinheiro",
    },
  });

  // Inicia com ESC @
  assert.equal(bytes[0], 0x1b);
  assert.equal(bytes[1], 0x40);
  // Termina com GS V 66 0 (corte parcial)
  assert.deepEqual(Array.from(bytes.slice(-4)), [0x1d, 0x56, 66, 0]);

  const texto = Buffer.from(bytes).toString("latin1");
  assert.match(texto, /#AB1234/);
  assert.match(texto, /OBRIGATORIO RETER RECEITA/);
  assert.match(texto, /LEVAR TROCO/);
  assert.match(texto, /2x Dipirona 1g/);
  assert.doesNotMatch(texto, /Item em falta/);
  assert.match(texto, /google\.com\/maps\/search/);
  assert.ok(bytesParaBase64(bytes).length > 40);
});

test("resumirLoteMotoboy soma trocos, detecta maquininha, receitas e gera romaneio ESC/POS + HTML", () => {
  const resumo = resumirLoteMotoboy([
    {
      id: "1",
      codigo: "P01",
      modo: "casa",
      totalCentavos: 2400,
      taxaEntregaCentavos: 100,
      cliente: { nome: "João", endereco: "Rua A, 10", pagamento: "Dinheiro (troco para R$ 50,00)" },
      alertasFarmacia: { receita: true, geladeira: false },
    },
    {
      id: "2",
      codigo: "P02",
      modo: "casa",
      totalCentavos: 3800,
      taxaEntregaCentavos: 200,
      cliente: { nome: "Carla", endereco: "Rua B, 20", pagamento: "Cartão de crédito" },
      alertasFarmacia: { receita: false, geladeira: true },
    },
    {
      id: "3",
      codigo: "P03",
      modo: "casa",
      totalCentavos: 1800,
      taxaEntregaCentavos: 200,
      cliente: { nome: "Pedro", endereco: "Rua C, 30", pagamento: "Dinheiro (troco para R$ 100,00)" },
    },
  ]);

  assert.equal(resumo.quantidade, 3);
  assert.equal(resumo.totalReceberCentavos, 2500 + 4000 + 2000);
  assert.equal(resumo.trocoTotalCentavos, 2500 + 8000); // R$ 25 + R$ 80 = R$ 105
  assert.equal(resumo.precisaMaquininha, true);
  assert.deepEqual(resumo.codigosReceita, ["P01"]);
  assert.deepEqual(resumo.codigosGeladeira, ["P02"]);

  const raw = gerarEscPosRomaneioMotoboy(resumo, "Thiago");
  assert.equal(raw[0], 0x1b);
  assert.deepEqual(Array.from(raw.slice(-4)), [0x1d, 0x56, 66, 0]);
  const textoRaw = Buffer.from(raw).toString("latin1");
  assert.match(textoRaw, /SAIDA MOTOBOY \(3\)/);
  assert.match(textoRaw, /RETER RECEITA: #P01/);

  const html = gerarHtmlRomaneioMotoboy(resumo, "Thiago");
  assert.match(html, /SAÍDA MOTOBOY \(3 sacolas\)/);
  assert.match(html, /SIM — LEVAR!/);
});
