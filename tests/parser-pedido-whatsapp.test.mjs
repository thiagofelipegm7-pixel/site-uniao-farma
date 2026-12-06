import assert from "node:assert/strict";
import test from "node:test";
import { interpretarMensagemWhatsapp } from "../app/parser-pedido-whatsapp.ts";

test("interpretarMensagemWhatsapp extrai produtos, rua, bairro, dinheiro e troco", () => {
  const res = interpretarMensagemWhatsapp(
    "Oi, manda 2 dipirona 1g e 1 neosaldina na Rua Inglaterra, 162, Nações Unidas, dinheiro troco pra 50",
  );
  assert.equal(res.modo, "casa");
  assert.equal(res.bairro, "Nações Unidas");
  assert.equal(res.rua, "Rua Inglaterra, 162");
  assert.equal(res.pagamento, "Dinheiro");
  assert.equal(res.trocoTipo, "para");
  assert.equal(res.trocoParaTexto, "50");
  assert.deepEqual(res.itens, [
    { termo: "dipirona 1g", quantidade: 2 },
    { termo: "neosaldina", quantidade: 1 },
  ]);
});

test("interpretarMensagemWhatsapp reconhece retirada, Pix e sem troco", () => {
  const retirada = interpretarMensagemWhatsapp("3x dorflex\n1 soro fisiológico\nVou retirar na loja\nPix");
  assert.equal(retirada.modo, "retirar");
  assert.equal(retirada.pagamento, "Pix");
  assert.deepEqual(retirada.itens, [
    { termo: "dorflex", quantidade: 3 },
    { termo: "soro fisiológico", quantidade: 1 },
  ]);

  const semTroco = interpretarMensagemWhatsapp("1 losartana 50mg\nRua A, 10 - Itacolomi\nDinheiro sem troco\nTel 31 99888-7766");
  assert.equal(semTroco.modo, "casa");
  assert.equal(semTroco.bairro, "Itacolomi");
  assert.equal(semTroco.pagamento, "Dinheiro");
  assert.equal(semTroco.trocoTipo, "sem");
  assert.equal(semTroco.telefone, "31 99888-7766");
});
