import assert from "node:assert/strict";
import test from "node:test";

const { dataBR, dataHoraBR, lerJson } = await import("../app/interno/webdecisor/formatos.ts");

test("data AAAA-MM-DD vira dd/mm/aaaa sem deslocar o dia", () => {
  assert.equal(dataBR("2026-11-01"), "01/11/2026");
  assert.equal(dataBR("2026-12-03T10:15:00"), "03/12/2026");
  assert.equal(dataBR(null), "—");
  assert.equal(dataBR(""), "—");
  assert.equal(dataBR("lixo"), "—");
});

test("data e hora inválidas não viram 01/01/1970 nem Invalid Date", () => {
  assert.equal(dataHoraBR(null), "—");
  assert.equal(dataHoraBR(undefined), "—");
  assert.equal(dataHoraBR("não é data"), "—");
  assert.match(dataHoraBR("2026-12-03T14:00:00.000Z"), /\d{2}\/\d{2}\/\d{4}/);
});

test("lerJson: 401 ou página de login vira mensagem de sessão expirada", async () => {
  await assert.rejects(lerJson(new Response("<html>login</html>", { status: 200, headers: { "content-type": "text/html; charset=utf-8" } })), /sessão expirou/);
  await assert.rejects(lerJson(new Response("", { status: 401 })), /sessão expirou/);
});

test("lerJson: erro JSON do servidor é mostrado; sucesso devolve o corpo", async () => {
  await assert.rejects(lerJson(new Response(JSON.stringify({ error: "período indisponível" }), { status: 404 })), /período indisponível/);
  const ok = await lerJson(new Response(JSON.stringify({ linhas: [1] }), { status: 200 }));
  assert.deepEqual(ok, { linhas: [1] });
});
