import test from "node:test";
import assert from "node:assert/strict";
import { validarCliente, telefoneLegivel } from "../app/cliente-pedido.ts";
import { eanDoSlug } from "../app/pedido-extras.ts";

test("cliente: entrega junta rua e bairro, valida celular e mostra o troco", () => {
  const c = validarCliente("casa", { nome: "  Maria   Silva ", rua: "Rua Inglaterra, 100", bairro: "Nações Unidas", telefone: "(31) 91234-5678", pagamento: "Dinheiro", trocoCentavos: 10000 });
  assert.equal(c.nome, "Maria Silva");
  assert.equal(c.endereco, "Rua Inglaterra, 100, Nações Unidas");
  assert.equal(c.telefone, "5531912345678");
  assert.match(c.pagamento ?? "", /^Dinheiro \(troco para R\$\s?100,00\)$/);

  const semTroco = validarCliente("casa", { nome: "João", rua: "Rua A, 10", bairro: "Fátima", pagamento: "Dinheiro", trocoCentavos: 0 });
  assert.equal(semTroco.pagamento, "Dinheiro (sem troco)");
});

test("cliente: retirada não guarda endereço nem troco", () => {
  const c = validarCliente("retirar", { nome: "Ana", rua: "Rua X, 1", bairro: "Centro", pagamento: "Dinheiro", trocoCentavos: 5000 });
  assert.equal(c.endereco, null);
  assert.equal(c.pagamento, "Dinheiro");
});

test("cliente: dado inválido vira null e nunca derruba o pedido", () => {
  assert.deepEqual(validarCliente("casa", null), { nome: null, endereco: null, telefone: null, pagamento: null });
  const c = validarCliente("casa", { nome: "A", rua: "ab", telefone: "123", pagamento: "Cheque" });
  assert.deepEqual(c, { nome: null, endereco: null, telefone: null, pagamento: null });
});

test("cliente: telefone legível", () => {
  assert.equal(telefoneLegivel("5531912345678"), "(31) 91234-5678");
  assert.equal(telefoneLegivel(null), "");
});

test("eanDoSlug resolve o código de barras do produto pelo catálogo e mapa de fotos", () => {
  assert.equal(eanDoSlug("oleo-elseve-extraordinario-100ml"), "7899026478909");
  assert.equal(eanDoSlug("produto-inexistente-xyz"), null);
});
