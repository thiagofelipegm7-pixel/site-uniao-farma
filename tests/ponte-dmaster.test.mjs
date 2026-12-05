import assert from "node:assert/strict";
import test from "node:test";
import { mensagemErroPonte, prepararItensParaPonte } from "../app/ponte-dmaster.ts";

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
