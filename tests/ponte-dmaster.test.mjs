import assert from "node:assert/strict";
import test from "node:test";
import {
  EAN_TAXA_ENTREGA_POR_CENTAVOS,
  eanTaxaEntrega,
  mensagemErroPonte,
  prepararItensParaPonte,
} from "../app/ponte-dmaster.ts";

test("prepararItensParaPonte filtra itens em falta, limpa EAN e separa itens sem código de barras", () => {
  const resultado = prepararItensParaPonte(
    [
      { nome: "Dipirona 1g", quantidade: 3, ean: "789-9547-500356" },
      { nome: "Produto Em Falta", quantidade: 1, ean: "7896094921979" },
      { nome: "Manipulado Sem EAN", quantidade: 2 },
      { nome: "Carmed Cereja", quantidade: 1, ean: "7897947614734" },
    ],
    [
      { estado: "separado" },
      { estado: "indisponivel" },
      { estado: "pendente" },
      { estado: "pendente" },
    ],
  );

  assert.deepEqual(resultado.itensValidos, [
    { nome: "Dipirona 1g", ean: "7899547500356", quantidade: 3 },
    { nome: "Carmed Cereja", ean: "7897947614734", quantidade: 1 },
  ]);
  assert.deepEqual(resultado.semEan, [{ nome: "Manipulado Sem EAN", quantidade: 2 }]);
  assert.equal(resultado.ignoradosEmFalta, 1);
  assert.equal(resultado.totalUnidades, 4);
});

test("mensagemErroPonte traduz erros operacionais da ponte com clareza", () => {
  assert.ok(mensagemErroPonte("janela_nao_encontrada", "DMaster PDV").includes("DMaster PDV"));
  assert.ok(mensagemErroPonte("cancelado_esc").includes("ESC"));
  assert.ok(mensagemErroPonte("foco_perdido").includes("foco"));
  assert.ok(mensagemErroPonte("nao_focou_janela").includes("Administrador"));
  assert.ok(mensagemErroPonte("chave_invalida").includes("Ajustes"));
});

test("códigos EAN-13 de taxa de entrega têm dígito verificador válido e entram só em entrega", () => {
  for (const [centavosStr, ean] of Object.entries(EAN_TAXA_ENTREGA_POR_CENTAVOS)) {
    assert.match(ean, /^200\d{10}$/, `EAN de ${centavosStr} deve ser 200 + 10 dígitos`);
    let soma = 0;
    for (let i = 0; i < 12; i++) soma += Number(ean[i]) * (i % 2 === 0 ? 1 : 3);
    const dv = (10 - (soma % 10)) % 10;
    assert.equal(Number(ean[12]), dv, `Dígito verificador inválido para ${ean}`);
  }
  assert.equal(eanTaxaEntrega(100), "2000000001005");
  assert.equal(eanTaxaEntrega(500), "2000000005003");
  assert.equal(eanTaxaEntrega(700), null);

  const entrega = prepararItensParaPonte(
    [{ nome: "Dipirona 1g", quantidade: 1, ean: "7899547500356" }],
    [{ estado: "separado" }],
    { modo: "casa", taxaEntregaCentavos: 200 },
  );
  assert.equal(entrega.taxaEntregaIncluida, true);
  assert.equal(entrega.itensValidos.length, 2);
  assert.equal(entrega.itensValidos[1].ean, "2000000002002");

  const retirada = prepararItensParaPonte(
    [{ nome: "Dipirona 1g", quantidade: 1, ean: "7899547500356" }],
    [{ estado: "separado" }],
    { modo: "retirar", taxaEntregaCentavos: 200 },
  );
  assert.equal(retirada.taxaEntregaIncluida, false);
  assert.equal(retirada.itensValidos.length, 1);
});
