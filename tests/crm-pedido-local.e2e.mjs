// Rode npm run build antes. Usa um Worker e um D1 descartáveis, sem credenciais da Meta.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { globSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { convertV4MiniflareOptions, Miniflare } from "miniflare";
import { linkSeparacaoDoPedido } from "../app/pedido-vinculado.ts";

test("CRM vincula pelo código da unidade; separação abre o UUID exato e persiste a decisão", { timeout: 60_000 }, async (t) => {
  const modulesRoot = fileURLToPath(new URL("../dist/server/", import.meta.url));
  const modules = ["index.js", ...globSync("**/*.js", { cwd: modulesRoot }).filter((f) => f !== "index.js")];
  const mf = new Miniflare(convertV4MiniflareOptions({
    d1Persist: false,
    modulesRoot,
    modules: modules.map((path) => ({ path: resolve(modulesRoot, path), type: "ESModule" })),
    compatibilityDate: "2026-08-06",
    compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
    d1Databases: { DB: "crm-pedido-local" },
    bindings: {
      STAFF_USER: "operador-teste",
      STAFF_PASSWORD: "senha-ficticia-local",
      STAFF_SECRET: randomUUID(),
      CRM_WHATSAPP_ENABLED: "on",
    },
  }));
  t.after(() => mf.dispose());
  const app = (path, options) => mf.dispatchFetch(`https://localhost${path}`, options);
  const login = await app("/api/interno/login", {
    method: "POST", redirect: "manual",
    body: new URLSearchParams({ user: "operador-teste", pass: "senha-ficticia-local", next: "/interno/crm" }),
  });
  assert.equal(login.status, 303);
  const cookie = login.headers.get("set-cookie")?.split(";")[0];
  assert.ok(cookie, "login interno não emitiu sessão");
  const headers = { cookie };
  const crm = "/api/interno/crm";
  const pre = "/api/interno/pre-vendas";
  // Inicializa as tabelas pelos pontos de entrada que a equipe já usa.
  for (const path of [crm, pre]) {
    const response = await app(path, { headers });
    assert.equal(response.status, 200, await response.text());
  }

  const db = await mf.getD1Database("DB");
  const real = randomUUID();
  const outra = randomUUID();
  const conversa = "987654321:550000000001";
  const agora = new Date().toISOString();
  const dados = JSON.stringify([{ nome: "Sabonete de teste", quantidade: 1, precoCentavos: 1200 }]);
  await db.batch([
    db.prepare(`INSERT INTO whatsapp_crm_conversas (id, canal, unidade, telefone, nome, status, atualizado_em, ultima_entrada_em)
      VALUES (?, '987654321', 'nacoes', '550000000001', 'Contato fictício', 'aguardando', ?, ?)`).bind(conversa, agora, agora),
    ...[[real, "nacoes"], [outra, "fatima"]].map(([id, unidade]) =>
      db.prepare(`INSERT INTO pre_venda (id, request_id, codigo, unidade, modo, itens_json, total_centavos, status, criado_em, atualizado_em)
        VALUES (?, ?, 'UF01', ?, 'casa', ?, 1200, 'atendimento', ?, ?)`).bind(id, id, unidade, dados, agora, agora)),
    db.prepare(`INSERT INTO pedido_logistica (pre_venda_id, etapa, itens_json, responsavel, atualizado_em)
      VALUES (?, 'aguardando_cliente', ?, 'Equipe teste', ?)`).bind(real, JSON.stringify([{ estado: "indisponivel", nota: "Aguardando resposta" }]), agora),
  ]);

  async function json(path, status, method = "GET", body) {
    const res = await app(path, {
      method,
      headers: body ? { ...headers, "content-type": "application/json" } : headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await res.json();
    assert.equal(res.status, status, JSON.stringify(result));
    return result;
  }

  const detalhe = `${crm}?${new URLSearchParams({ id: conversa })}`;
  const encontrados = await json(`${detalhe}&pedido=UF01`, 200);
  assert.deepEqual(encontrados.pedidos.map((p) => p.id), [real]);
  await json(crm, 404, "POST", { id: conversa, acao: "vincular_pedido", valor: outra });
  await json(crm, 200, "POST", { id: conversa, acao: "vincular_pedido", valor: real });
  const { pedido } = await json(detalhe, 200);
  const link = linkSeparacaoDoPedido(pedido.id);
  assert.equal(link, `/interno/separacao?pedido=${real}`);
  assert.ok(!link.includes(conversa));
  const semLogin = await app(`${pre}?pedido=${real}`, { redirect: "manual" });
  assert.equal(semLogin.status, 307);
  assert.equal(new URL(semLogin.headers.get("location"), "https://localhost").pathname, "/interno/entrar");
  const linkSemSessao = await app(link, { redirect: "manual" });
  assert.equal(linkSemSessao.status, 307);
  const loginDoPedido = new URL(linkSemSessao.headers.get("location"), "https://localhost");
  assert.equal(loginDoPedido.searchParams.get("next"), link);
  await json(`${pre}?pedido=UF01`, 400);
  await json(`${pre}?pedido=${real}&pedido=${outra}`, 400);
  const tela = await app(link, { headers });
  assert.equal(tela.status, 200);
  assert.match(await tela.text(), /Pedido vinculado no CRM/);

  const selecionado = `${pre}?pedido=${real}`;
  const inicial = await json(selecionado, 200);
  assert.deepEqual(inicial.preVendas.map((p) => p.id), [real]);
  assert.equal(inicial.preVendas[0].logistica.etapa, "aguardando_cliente");
  const decisao = { estado: "substituido", nota: "Cliente aceitou sabonete neutro de teste" };
  const edicao = { id: real, etapa: "separando", itens: [decisao], responsavel: "Equipe teste", atualizadoEm: agora };
  await json("/api/interno/logistica", 200, "PATCH", edicao);
  await json("/api/interno/logistica", 409, "PATCH", edicao);
  const reaberto = await json(selecionado, 200);
  assert.deepEqual(reaberto.preVendas[0].logistica.itens, [decisao]);
  assert.equal(reaberto.preVendas[0].logistica.etapa, "separando");
  assert.equal((await json(detalhe, 200)).pedido.id, real);
  assert.deepEqual((await json(`${pre}?pedido=${randomUUID()}`, 200)).preVendas, []);
});
