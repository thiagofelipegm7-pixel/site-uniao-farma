import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { extrairMensagensCrm, extractInboundMessages } from "../app/whatsapp-cloud.ts";
import { checkStaffLogin, createStaffSession, operadoresStaff, usuarioDaSessaoStaff } from "../app/staff-auth.ts";

test("classifica respostas do celular sem misturá-las às métricas de entrada", () => {
  const metadata = { phone_number_id: "12345678901", display_phone_number: "5531987629909" };
  const stamp = "1795968000";
  const bsuid = "BR.1234567890123456";
  const payload = {
    object: "whatsapp_business_account",
    entry: [{ changes: [
      { field: "messages", value: { metadata, contacts: [{ user_id: bsuid, profile: { name: "Contato de teste" } }],
        messages: [{ id: "entrada-1", from_user_id: bsuid, timestamp: stamp, type: "text", text: { body: "Olá" } }] } },
      { field: "smb_message_echoes", value: { metadata, message_echoes: [
        { id: "eco-1", to_user_id: bsuid, timestamp: stamp, type: "text", text: { body: "Resposta pelo celular" } },
        { id: "eco-2", to: "5500000000021", timestamp: stamp, type: "image" },
        { id: "invalido", timestamp: stamp, type: "text", text: { body: "Sem destinatário" } },
      ] } },
    ] }],
  };

  const mensagens = extrairMensagensCrm(payload, Number(stamp) * 1000);
  assert.deepEqual(mensagens.map(({ id, tipo, telefone, bsuid, texto }) => [id, tipo, telefone, bsuid, texto]), [
    ["entrada-1", "entrada", "", bsuid, "Olá"],
    ["eco-1", "celular", "", bsuid, "Resposta pelo celular"],
    ["eco-2", "celular", "5500000000021", "", "[Imagem]"],
  ]);
  assert.equal(mensagens[0].unidade, "nacoes");
  assert.deepEqual(extractInboundMessages(payload).map(({ id }) => id), ["entrada-1"]);
});

test("identifica o operador pelo login e preserva a sessão compartilhada anterior", async () => {
  const vars = ["STAFF_USER", "STAFF_PASSWORD", "STAFF_SECRET", "STAFF_ACCOUNTS_JSON"];
  const antes = Object.fromEntries(vars.map((chave) => [chave, process.env[chave]]));
  try {
    process.env.STAFF_USER = "uniao";
    process.env.STAFF_PASSWORD = "senha-compartilhada";
    process.env.STAFF_SECRET = "assinatura-local-de-teste";
    process.env.STAFF_ACCOUNTS_JSON = JSON.stringify([
      { usuario: "ana", nome: "Ana", senha: "senha-da-ana-teste" },
      { usuario: "bia", nome: "Bia", senha: "senha-da-bia-teste" },
    ]);
    assert.equal(checkStaffLogin("ana", "senha-da-ana-teste"), true);
    assert.equal(checkStaffLogin("ana", "senha-da-bia-teste"), false);
    assert.deepEqual(operadoresStaff().map(({ usuario }) => usuario), ["uniao", "ana", "bia"]);

    const sessao = await createStaffSession("ana");
    assert.equal(await usuarioDaSessaoStaff(sessao), "ana");
    assert.equal(await usuarioDaSessaoStaff(sessao.replace(".ana.", ".bia.")), null);

    const anterior = `v1.${Date.now() + 60_000}`;
    const assinatura = createHmac("sha256", process.env.STAFF_SECRET).update(anterior).digest("hex");
    assert.equal(await usuarioDaSessaoStaff(`${anterior}.${assinatura}`), "uniao");

    delete process.env.STAFF_ACCOUNTS_JSON;
    assert.equal(await usuarioDaSessaoStaff(sessao), null);
  } finally {
    for (const chave of vars) {
      if (antes[chave] === undefined) delete process.env[chave];
      else process.env[chave] = antes[chave];
    }
  }
});
