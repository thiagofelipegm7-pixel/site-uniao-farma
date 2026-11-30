import { env } from "cloudflare:workers";
import { UNITS } from "./site-config";
import { operadoresStaff } from "./staff-auth";
import { provedorWhatsApp, sendWhatsAppText, type MensagemCrmWhatsApp } from "./whatsapp-cloud";

export const ESTADOS_CRM = ["novo", "em_atendimento", "aguardando", "aguardando_loja", "encerrado"] as const;
export type EstadoCrm = (typeof ESTADOS_CRM)[number];
export type ModoCrm = "demo" | "real";

const CANAL_DEMO = "demo";
const DIA = 86_400_000;
const RETENCAO_DIAS = 90;

const SCHEMA_CRM = [
  `CREATE TABLE IF NOT EXISTS whatsapp_crm_conversas (
    id TEXT PRIMARY KEY, canal TEXT NOT NULL, unidade TEXT NOT NULL,
    telefone TEXT NOT NULL, nome TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'novo', atualizado_em TEXT NOT NULL,
    ultima_entrada_em TEXT NOT NULL, nao_lidas INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS whatsapp_crm_mensagens (
    id TEXT PRIMARY KEY, conversa_id TEXT NOT NULL REFERENCES whatsapp_crm_conversas(id) ON DELETE CASCADE,
    tipo TEXT NOT NULL, texto TEXT NOT NULL, criada_em TEXT NOT NULL,
    estado_envio TEXT NOT NULL DEFAULT 'registrada'
  )`,
  `CREATE INDEX IF NOT EXISTS whatsapp_crm_historico
    ON whatsapp_crm_mensagens (conversa_id, criada_em DESC, id DESC)`,
  `CREATE INDEX IF NOT EXISTS whatsapp_crm_fila ON whatsapp_crm_conversas (atualizado_em DESC)`,
  `CREATE INDEX IF NOT EXISTS whatsapp_crm_retencao ON whatsapp_crm_mensagens (criada_em)`,
  `CREATE INDEX IF NOT EXISTS whatsapp_crm_contato ON whatsapp_crm_conversas (canal, telefone)`,
  `CREATE TABLE IF NOT EXISTS whatsapp_crm_atendimento (
    conversa_id TEXT PRIMARY KEY REFERENCES whatsapp_crm_conversas(id) ON DELETE CASCADE,
    responsavel TEXT, pedido_id TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS whatsapp_crm_identidades (
    canal TEXT NOT NULL, bsuid TEXT NOT NULL,
    conversa_id TEXT NOT NULL REFERENCES whatsapp_crm_conversas(id) ON DELETE CASCADE,
    PRIMARY KEY (canal, bsuid)
  )`,
  `CREATE INDEX IF NOT EXISTS whatsapp_crm_identidade_conversa ON whatsapp_crm_identidades (conversa_id)`,
  `CREATE TABLE IF NOT EXISTS whatsapp_crm_contatos_v2 (
    id TEXT PRIMARY KEY, modo TEXT NOT NULL, unidade TEXT NOT NULL, nome TEXT NOT NULL, telefone TEXT NOT NULL,
    observacoes TEXT NOT NULL DEFAULT '', atualizado_em TEXT NOT NULL, atualizado_por TEXT NOT NULL,
    UNIQUE (modo, unidade, telefone)
  )`,
  `CREATE TABLE IF NOT EXISTS whatsapp_crm_respostas (
    id TEXT PRIMARY KEY, titulo TEXT NOT NULL, texto TEXT NOT NULL, atualizado_em TEXT NOT NULL, atualizado_por TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS whatsapp_crm_auditoria (
    id TEXT PRIMARY KEY, entidade TEXT NOT NULL, entidade_id TEXT NOT NULL, acao TEXT NOT NULL,
    operador TEXT NOT NULL, criada_em TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS whatsapp_crm_auditoria_data ON whatsapp_crm_auditoria (criada_em DESC)`,
];

const SELECT_CONVERSAS = `WITH fila AS (
  SELECT c.id, c.nome, c.telefone, c.unidade, c.status, a.responsavel, a.pedido_id AS pedidoId,
    c.atualizado_em AS atualizadoEm, c.ultima_entrada_em AS ultimaEntradaEm, c.nao_lidas AS naoLidas,
    COALESCE((SELECT MAX(s.criada_em) FROM whatsapp_crm_mensagens s
      WHERE s.conversa_id = c.id AND s.tipo = 'saida' AND s.estado_envio = 'registrada'), '') AS ultimaSaida,
    COALESCE((SELECT m.texto FROM whatsapp_crm_mensagens m
      WHERE m.conversa_id = c.id AND m.tipo != 'nota' AND m.estado_envio = 'registrada'
      ORDER BY m.criada_em DESC, m.id DESC LIMIT 1), '') AS preview
  FROM whatsapp_crm_conversas c
  LEFT JOIN whatsapp_crm_atendimento a ON a.conversa_id = c.id
  WHERE (c.canal = ?) = ?
)
SELECT fila.*, CASE WHEN status <> 'encerrado'
  THEN COALESCE((SELECT MIN(e.criada_em) FROM whatsapp_crm_mensagens e
    WHERE e.conversa_id = fila.id AND e.tipo = 'entrada' AND (
      e.criada_em > fila.ultimaSaida OR (e.criada_em = fila.ultimaSaida AND e.rowid > (
        SELECT MAX(s.rowid) FROM whatsapp_crm_mensagens s WHERE s.conversa_id = fila.id
        AND s.tipo = 'saida' AND s.estado_envio = 'registrada' AND s.criada_em = fila.ultimaSaida))
    )), CASE WHEN ultimaEntradaEm > ultimaSaida THEN NULLIF(ultimaEntradaEm, '') END)
  ELSE NULL END AS pendenteDesde
FROM fila`;

type Conversa = {
  id: string;
  nome: string;
  telefone: string;
  unidade: string;
  status: EstadoCrm;
  atualizadoEm: string;
  ultimaEntradaEm: string;
  naoLidas: number;
  preview: string;
  pendenteDesde: string | null;
  responsavel: string | null;
  pedidoId: string | null;
};

type Mensagem = { id: string; tipo: "entrada" | "saida" | "nota"; texto: string; criadaEm: string; origem: "celular" | null };

type ResultadoD1 = { meta: { changes: number } };
type StatementCrm = {
  bind(...values: unknown[]): StatementCrm;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<ResultadoD1>;
};
type BancoCrm = {
  prepare(sql: string): StatementCrm;
  batch(statements: StatementCrm[]): Promise<unknown>;
};

export class ErroCrm extends Error {
  constructor(readonly status: number, mensagem: string) {
    super(mensagem);
  }
}

export function crmWhatsAppHabilitado() {
  return process.env.CRM_WHATSAPP_ENABLED === "on";
}

export function modoCrm(url: URL): ModoCrm {
  if (process.env.CRM_WHATSAPP_DEMO === "on" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    return "demo";
  }
  if (crmWhatsAppHabilitado()) return "real";
  throw new ErroCrm(503, "CRM aguardando ativação. Confira a configuração do WhatsApp Business.");
}

export function envioCrmDisponivel(modo: ModoCrm) {
  const credencial = provedorWhatsApp() === "360dialog"
    ? process.env.WHATSAPP_360DIALOG_API_KEY?.trim() || process.env.WHATSAPP_360DIALOG_API_KEY_NACOES?.trim() ||
      process.env.WHATSAPP_360DIALOG_API_KEY_FATIMA?.trim() || process.env.WHATSAPP_360DIALOG_API_KEY_ITACOLOMI?.trim()
    : process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  return modo === "demo" || Boolean(credencial);
}

async function prepararBanco(db: BancoCrm) {
  await db.batch(SCHEMA_CRM.map((sql) => db.prepare(sql)));
}

function bancoCrm(): BancoCrm {
  const db = (env as { DB?: BancoCrm }).DB;
  if (!db) throw new ErroCrm(503, "Banco de dados do CRM indisponível.");
  return db;
}

export async function limparCrm(db: BancoCrm, agora = Date.now()) {
  await prepararBanco(db);
  const limite = new Date(agora - RETENCAO_DIAS * DIA).toISOString();
  await db.batch([
    db.prepare(`DELETE FROM whatsapp_crm_mensagens
      WHERE criada_em < ? AND EXISTS (
        SELECT 1 FROM whatsapp_crm_conversas c WHERE c.id = conversa_id AND c.canal != ?
      )`).bind(limite, CANAL_DEMO),
    db.prepare("DELETE FROM whatsapp_crm_conversas WHERE canal != ? AND atualizado_em < ?").bind(CANAL_DEMO, limite),
    db.prepare("DELETE FROM whatsapp_crm_auditoria WHERE criada_em < ?").bind(limite),
  ]);
}

function idConversa(canal: string, telefone: string) {
  return `${canal}:${telefone}`;
}

async function localizarConversa(db: BancoCrm, evento: MensagemCrmWhatsApp) {
  const { canal, telefone, bsuid } = evento;
  const porTelefone = telefone && await db.prepare(`SELECT id FROM whatsapp_crm_conversas
    WHERE canal = ? AND telefone = ? ORDER BY id LIMIT 1`).bind(canal, telefone).first<{ id: string }>();
  const porIdentidade = bsuid && await db.prepare(`SELECT conversa_id AS id FROM whatsapp_crm_identidades
    WHERE canal = ? AND bsuid = ?`).bind(canal, bsuid).first<{ id: string }>();
  if (porTelefone && porIdentidade && porTelefone.id !== porIdentidade.id) {
    // O webhook posterior que traz os dois identificadores reúne o histórico que já existia.
    const primaria = porTelefone.id;
    const secundaria = porIdentidade.id;
    await db.batch([
      db.prepare(`UPDATE whatsapp_crm_conversas SET
        atualizado_em = MAX(atualizado_em, COALESCE((SELECT atualizado_em FROM whatsapp_crm_conversas WHERE id = ?), '')),
        ultima_entrada_em = MAX(ultima_entrada_em, COALESCE((SELECT ultima_entrada_em FROM whatsapp_crm_conversas WHERE id = ?), '')),
        nao_lidas = nao_lidas + COALESCE((SELECT nao_lidas FROM whatsapp_crm_conversas WHERE id = ?), 0)
        WHERE id = ?`).bind(secundaria, secundaria, secundaria, primaria),
      db.prepare(`INSERT INTO whatsapp_crm_atendimento (conversa_id, responsavel, pedido_id)
        SELECT ?, responsavel, pedido_id FROM whatsapp_crm_atendimento WHERE conversa_id = ?
        ON CONFLICT(conversa_id) DO UPDATE SET responsavel = COALESCE(responsavel, excluded.responsavel),
        pedido_id = COALESCE(pedido_id, excluded.pedido_id)`).bind(primaria, secundaria),
      db.prepare("UPDATE whatsapp_crm_mensagens SET conversa_id = ? WHERE conversa_id = ?").bind(primaria, secundaria),
      db.prepare("UPDATE whatsapp_crm_identidades SET conversa_id = ? WHERE conversa_id = ?").bind(primaria, secundaria),
      db.prepare("DELETE FROM whatsapp_crm_conversas WHERE id = ?").bind(secundaria),
    ]);
  }
  return (porTelefone && porTelefone.id) || (porIdentidade && porIdentidade.id) || idConversa(canal, telefone || bsuid);
}

export async function registrarMensagensCrm(eventos: MensagemCrmWhatsApp[]) {
  if (!eventos.length) return;
  const db = bancoCrm();
  await limparCrm(db);
  const limite = new Date(Date.now() - RETENCAO_DIAS * DIA).toISOString();
  for (const evento of eventos) {
    if (evento.criadaEm < limite) continue;
    const entrada = evento.tipo === "entrada";
    const historico = Boolean(evento.historico);
    const conversa = await localizarConversa(db, evento);
    const mensagem = `${evento.tipo}:${evento.id}`;
    const operacoes = [
      db.prepare(`INSERT INTO whatsapp_crm_conversas
        (id, canal, unidade, telefone, nome, atualizado_em, ultima_entrada_em, nao_lidas, status)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM whatsapp_crm_mensagens WHERE id = ?)
        ON CONFLICT(id) DO UPDATE SET
          telefone = CASE WHEN excluded.telefone != '' THEN excluded.telefone ELSE telefone END,
          nome = CASE WHEN excluded.nome != '' AND (nome = '' OR excluded.ultima_entrada_em >= ultima_entrada_em)
            THEN excluded.nome ELSE nome END,
          atualizado_em = MAX(atualizado_em, excluded.atualizado_em),
          ultima_entrada_em = MAX(ultima_entrada_em, excluded.ultima_entrada_em),
          nao_lidas = nao_lidas + excluded.nao_lidas,
          status = CASE
            WHEN ? = 1 THEN status
            WHEN status = 'encerrado' AND excluded.ultima_entrada_em >= (substr(atualizado_em, 1, 19) || '.000Z') THEN 'novo'
            WHEN status = 'aguardando' AND excluded.ultima_entrada_em > ultima_entrada_em THEN 'em_atendimento'
            WHEN status = 'novo' AND excluded.status = 'em_atendimento' AND excluded.atualizado_em >= ultima_entrada_em THEN 'em_atendimento'
            ELSE status END`).bind(
        conversa, evento.canal, evento.unidade, evento.telefone, evento.nome,
        evento.criadaEm, entrada ? evento.criadaEm : "", Number(entrada && !historico),
        historico ? "encerrado" : entrada ? "novo" : "em_atendimento", mensagem, Number(historico),
      ),
      db.prepare(`INSERT INTO whatsapp_crm_mensagens (id, conversa_id, tipo, texto, criada_em)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`).bind(
        mensagem, conversa, entrada ? "entrada" : "saida", evento.texto, evento.criadaEm,
      ),
    ];
    if (evento.bsuid) operacoes.push(db.prepare(`INSERT INTO whatsapp_crm_identidades (canal, bsuid, conversa_id)
      SELECT ?, ?, id FROM whatsapp_crm_conversas WHERE id = ?
      ON CONFLICT(canal, bsuid) DO UPDATE SET conversa_id = excluded.conversa_id`).bind(evento.canal, evento.bsuid, conversa));
    await db.batch(operacoes);
  }
}

export async function registrarContatosCoexistencia(contatos: Array<{ unidade: string; telefone: string; nome: string }>) {
  if (!contatos.length) return;
  const db = bancoCrm();
  await limparCrm(db);
  const agora = new Date().toISOString();
  for (const contato of contatos) {
    const atual = await db.prepare(`SELECT id, nome, atualizado_por AS atualizadoPor FROM whatsapp_crm_contatos_v2
      WHERE modo = 'real' AND unidade = ? AND telefone = ?`).bind(contato.unidade, contato.telefone)
      .first<{ id: string; nome: string; atualizadoPor: string }>();
    if (atual) {
      if (atual.atualizadoPor === "whatsapp") {
        await db.prepare(`UPDATE whatsapp_crm_contatos_v2 SET nome = ?, atualizado_em = ?, atualizado_por = 'whatsapp'
          WHERE id = ?`).bind(contato.nome || atual.nome, agora, atual.id).run();
      }
      continue;
    }
    const id = `real:${contato.unidade}:${contato.telefone}`;
    await db.prepare(`INSERT INTO whatsapp_crm_contatos_v2
      (id, modo, unidade, nome, telefone, observacoes, atualizado_em, atualizado_por)
      VALUES (?, 'real', ?, ?, ?, '', ?, 'whatsapp') ON CONFLICT(id) DO NOTHING`)
      .bind(id, contato.unidade, contato.nome || contato.telefone, contato.telefone, agora).run();
  }
}

const DEMO: Array<{
  nome: string; unidade: string; horas: number; status: EstadoCrm; texto: string; resposta?: string;
}> = [
  { nome: "Mariana Costa", unidade: "nacoes", horas: 0.1, status: "novo", texto: "Oi, boa tarde! Vocês entregam no bairro Nações Unidas?" },
  { nome: "Rafael Lima", unidade: "fatima", horas: 0.5, status: "em_atendimento", texto: "Boa tarde! Até que horas posso passar aí hoje?", resposta: "Boa tarde, Rafael! Vou confirmar o horário da unidade para você." },
  { nome: "Beatriz Almeida", unidade: "itacolomi", horas: 1.5, status: "aguardando", texto: "Posso buscar meu pedido no balcão?", resposta: "Pode sim! Você consegue me passar o número do pedido?" },
  { nome: "Daniel Souza", unidade: "nacoes", horas: 2, status: "novo", texto: "Qual o endereço da loja de Nações Unidas?" },
  { nome: "Carla Oliveira", unidade: "fatima", horas: 30, status: "encerrado", texto: "Obrigada, encontrei a loja!" },
];

async function prepararDemo(db: BancoCrm) {
  const agora = Date.now();
  const existente = await db.prepare("SELECT MAX(ultima_entrada_em) AS ultima FROM whatsapp_crm_conversas WHERE canal = ?")
    .bind(CANAL_DEMO).first<{ ultima: string | null }>();
  if (existente?.ultima) {
    // Mantém uma conversa simulada disponível após a janela das amostras anteriores.
    if (Date.parse(existente.ultima) > agora - DIA) return;
    const id = idConversa(CANAL_DEMO, "5500000000001");
    const mensagem = `demo:retorno:${Math.floor(agora / DIA)}`;
    const data = new Date(agora).toISOString();
    await db.batch([
      db.prepare(`INSERT INTO whatsapp_crm_mensagens (id, conversa_id, tipo, texto, criada_em)
        SELECT ?, id, 'entrada', ?, ? FROM whatsapp_crm_conversas WHERE id = ? ON CONFLICT(id) DO NOTHING`)
        .bind(mensagem, "Olá! Posso retirar o pedido na unidade hoje?", data, id),
      db.prepare(`UPDATE whatsapp_crm_conversas SET ultima_entrada_em = ?, atualizado_em = ?, nao_lidas = nao_lidas + 1,
        status = 'novo' WHERE id = ? AND changes() = 1`).bind(data, data, id),
    ]);
    return;
  }
  await db.batch(DEMO.flatMap((item, index) => {
    const telefone = `550000000000${index + 1}`;
    const conversa = idConversa(CANAL_DEMO, telefone);
    const entrada = new Date(agora - item.horas * 3_600_000).toISOString();
    const atualizacao = item.resposta ? new Date(Date.parse(entrada) + 60_000).toISOString() : entrada;
    const statements = [
      db.prepare(`INSERT INTO whatsapp_crm_conversas
        (id, canal, unidade, telefone, nome, status, atualizado_em, ultima_entrada_em, nao_lidas)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`).bind(
        conversa, CANAL_DEMO, item.unidade, telefone, item.nome, item.status, atualizacao, entrada, Number(item.status === "novo"),
      ),
      db.prepare(`INSERT INTO whatsapp_crm_mensagens (id, conversa_id, tipo, texto, criada_em)
        VALUES (?, ?, 'entrada', ?, ?) ON CONFLICT(id) DO NOTHING`).bind(`demo:entrada:${index}`, conversa, item.texto, entrada),
    ];
    if (item.resposta) statements.push(db.prepare(`INSERT INTO whatsapp_crm_mensagens (id, conversa_id, tipo, texto, criada_em)
      VALUES (?, ?, 'saida', ?, ?) ON CONFLICT(id) DO NOTHING`).bind(`demo:saida:${index}`, conversa, item.resposta, atualizacao));
    return statements;
  }));
}

async function bancoParaModo(modo: ModoCrm) {
  const db = bancoCrm();
  if (modo === "demo") {
    await prepararBanco(db);
    await prepararDemo(db);
  } else {
    await limparCrm(db);
  }
  return db;
}

function rotularConversa(conversa: Conversa) {
  return { ...conversa, unidade: UNITS.find((unidade) => unidade.id === conversa.unidade)?.shortName ?? conversa.unidade };
}

export async function listarConversasCrm(modo: ModoCrm, busca = "") {
  const db = await bancoParaModo(modo);
  const termo = busca.trim().slice(0, 120).toLocaleLowerCase("pt-BR");
  const { results } = await db.prepare(`${SELECT_CONVERSAS}
    WHERE ? = '' OR lower(nome) LIKE '%' || ? || '%' OR lower(telefone) LIKE '%' || ? || '%'
      OR lower(preview) LIKE '%' || ? || '%' OR id IN (SELECT conversa_id FROM whatsapp_crm_mensagens WHERE lower(texto) LIKE '%' || ? || '%')
    ORDER BY pendenteDesde IS NULL, pendenteDesde, atualizadoEm DESC, id LIMIT 500`)
    .bind(CANAL_DEMO, Number(modo === "demo"), termo, termo, termo, termo, termo).all<Conversa>();
  return results.map(rotularConversa);
}

const RESPOSTAS_PADRAO = [
  ["pedido", "Confirmar pedido", "Olá! Recebemos seu pedido aqui na União Farma. Já estamos conferindo o estoque e o total — você prefere entrega ou retirada grátis na loja? O pagamento é só na entrega ou no balcão (Pix, dinheiro ou cartão)."],
  ["receita", "Pedir receita", "Olá! Para dispensar medicamento com receita, o nosso farmacêutico confere a foto nítida da receita inteira ou o PDF do Memed antes de separar. Pode enviar aqui?"],
  ["controlado", "Controlados (loja)", "Controlados (Portaria 344/98) e antimicrobianos são dispensados apenas presencialmente na loja, com avaliação do farmacêutico e retenção da receita original."],
  ["entrega", "Cotar entrega", "Entregamos sim nos bairros atendidos pela loja. Pode mandar o seu bairro e os itens que já confirmo disponibilidade, taxa e prazo agora."],
] as const;

export async function respostasRapidasCrm(modo: ModoCrm) {
  const db = await bancoParaModo(modo);
  await db.batch(RESPOSTAS_PADRAO.map(([id, titulo, texto]) => db.prepare(`INSERT INTO whatsapp_crm_respostas
    (id, titulo, texto, atualizado_em, atualizado_por) VALUES (?, ?, ?, ?, 'sistema') ON CONFLICT(id) DO NOTHING`)
    .bind(id, titulo, texto, new Date().toISOString())));
  const { results } = await db.prepare("SELECT id, titulo, texto FROM whatsapp_crm_respostas ORDER BY titulo").all<{ id: string; titulo: string; texto: string }>();
  return results;
}

export async function salvarRespostaRapidaCrm(modo: ModoCrm, id: string, titulo: string, texto: string, usuario: string) {
  const db = await bancoParaModo(modo);
  const agora = new Date().toISOString();
  await db.prepare(`INSERT INTO whatsapp_crm_respostas (id, titulo, texto, atualizado_em, atualizado_por)
    VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET titulo = excluded.titulo, texto = excluded.texto,
    atualizado_em = excluded.atualizado_em, atualizado_por = excluded.atualizado_por`)
    .bind(id, titulo, texto, agora, usuario).run();
  await registrarAuditoria(db, "resposta", id, "editar", usuario, agora);
}

export async function listarClientesCrm(modo: ModoCrm, busca = "") {
  const db = await bancoParaModo(modo);
  const termo = busca.trim().slice(0, 120).toLocaleLowerCase("pt-BR");
  const { results } = await db.prepare(`SELECT COALESCE(m.id, ? || ':' || c.unidade || ':' || c.telefone) AS id, c.id AS conversaId,
    COALESCE(m.nome, c.nome) AS nome, c.telefone, c.unidade, c.atualizado_em AS atualizadoEm, COALESCE(m.observacoes, '') AS observacoes
    FROM whatsapp_crm_conversas c LEFT JOIN whatsapp_crm_contatos_v2 m
      ON m.modo = ? AND m.unidade = c.unidade AND m.telefone = c.telefone
    WHERE (c.canal = ?) = ? AND (? = '' OR lower(COALESCE(m.nome, c.nome)) LIKE '%' || ? || '%' OR lower(c.telefone) LIKE '%' || ? || '%')
    UNION ALL
    SELECT m.id, NULL AS conversaId, m.nome, m.telefone, m.unidade, m.atualizado_em AS atualizadoEm, m.observacoes
    FROM whatsapp_crm_contatos_v2 m WHERE m.modo = ? AND NOT EXISTS (
      SELECT 1 FROM whatsapp_crm_conversas c WHERE (c.canal = ?) = ? AND c.unidade = m.unidade AND c.telefone = m.telefone)
      AND (? = '' OR lower(m.nome) LIKE '%' || ? || '%' OR lower(m.telefone) LIKE '%' || ? || '%')
    ORDER BY nome LIMIT 500`).bind(`${modo}`, modo, CANAL_DEMO, Number(modo === "demo"), termo, termo, termo,
      modo, CANAL_DEMO, Number(modo === "demo"), termo, termo, termo).all<{
      id: string; conversaId: string | null; nome: string; telefone: string; unidade: string; atualizadoEm: string; observacoes: string;
    }>();
  return results.map((item) => ({ ...rotularConversa({ ...item, status: "novo", ultimaEntradaEm: "", preview: "", naoLidas: 0, pendenteDesde: null, responsavel: null, pedidoId: null }), observacoes: item.observacoes }));
}

export async function salvarContatoCrm(modo: ModoCrm, dados: { id?: string; conversaId?: string; nome: string; telefone: string; unidade: string; observacoes: string }, usuario: string) {
  const db = await bancoParaModo(modo);
  const agora = new Date().toISOString();
  let id = dados.id;
  if (!id) {
    const telefone = dados.telefone.replace(/\D/g, "");
    id = `${modo}:${dados.unidade}:${telefone}`;
  }
  const telefone = dados.telefone.replace(/\D/g, "");
  const duplicado = await db.prepare("SELECT id FROM whatsapp_crm_contatos_v2 WHERE modo = ? AND unidade = ? AND telefone = ?")
    .bind(modo, dados.unidade, telefone).first<{ id: string }>();
  if (duplicado && duplicado.id !== id) throw new ErroCrm(409, "Este número já está cadastrado nesta unidade.");
  await db.prepare(`INSERT INTO whatsapp_crm_contatos_v2 (id, modo, unidade, nome, telefone, observacoes, atualizado_em, atualizado_por)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET unidade = excluded.unidade, nome = excluded.nome,
    telefone = excluded.telefone, observacoes = excluded.observacoes, atualizado_em = excluded.atualizado_em, atualizado_por = excluded.atualizado_por`)
    .bind(id, modo, dados.unidade, dados.nome, telefone, dados.observacoes, agora, usuario).run();
  if (dados.conversaId) await db.prepare("UPDATE whatsapp_crm_conversas SET nome = ?, telefone = ?, unidade = ?, atualizado_em = ? WHERE id = ? AND (canal = ?) = ?")
    .bind(dados.nome, telefone, dados.unidade, agora, dados.conversaId, CANAL_DEMO, Number(modo === "demo")).run();
  await registrarAuditoria(db, "contato", id, dados.id ? "editar" : "criar", usuario, agora);
  return id;
}

export async function indicadoresCrm(modo: ModoCrm, dias: number) {
  const db = await bancoParaModo(modo);
  const desde = new Date(Date.now() - dias * DIA).toISOString();
  const result = await db.prepare(`SELECT
    (SELECT COUNT(*) FROM whatsapp_crm_conversas WHERE (canal = ?) = ? AND atualizado_em >= ?) AS conversas,
    (SELECT COUNT(*) FROM whatsapp_crm_mensagens m JOIN whatsapp_crm_conversas c ON c.id = m.conversa_id WHERE (c.canal = ?) = ? AND m.tipo = 'entrada' AND m.criada_em >= ?) AS recebidas,
    (SELECT COUNT(*) FROM whatsapp_crm_mensagens m JOIN whatsapp_crm_conversas c ON c.id = m.conversa_id WHERE (c.canal = ?) = ? AND m.tipo = 'saida' AND m.estado_envio = 'registrada' AND m.criada_em >= ?) AS respondidas,
    (SELECT COUNT(*) FROM whatsapp_crm_conversas WHERE (canal = ?) = ? AND status = 'encerrado' AND atualizado_em >= ?) AS encerradas`)
    .bind(CANAL_DEMO, Number(modo === "demo"), desde, CANAL_DEMO, Number(modo === "demo"), desde,
      CANAL_DEMO, Number(modo === "demo"), desde, CANAL_DEMO, Number(modo === "demo"), desde)
    .first<{ conversas: number; recebidas: number; respondidas: number; encerradas: number }>();
  const media = await db.prepare(`WITH entradas AS (SELECT conversa_id, criada_em, rowid FROM whatsapp_crm_mensagens WHERE tipo = 'entrada' AND criada_em >= ?),
    primeira AS (SELECT e.conversa_id, e.criada_em, MIN(s.criada_em) AS resposta FROM entradas e JOIN whatsapp_crm_mensagens s
    ON s.conversa_id = e.conversa_id AND s.tipo = 'saida' AND s.estado_envio = 'registrada' AND s.criada_em >= e.criada_em
    GROUP BY e.conversa_id, e.rowid)
    SELECT AVG(MAX(0, (julianday(resposta) - julianday(criada_em)) * 86400)) AS segundos FROM primeira`)
    .bind(desde).first<{ segundos: number | null }>();
  return { ...(result ?? { conversas: 0, recebidas: 0, respondidas: 0, encerradas: 0 }), segundosAteResposta: Math.round(media?.segundos ?? 0), dias };
}

export async function salvarAuditoriaCrm(modo: ModoCrm, entidade: string, entidadeId: string, acao: string, operador: string) {
  const db = await bancoParaModo(modo);
  await registrarAuditoria(db, entidade, entidadeId, acao, operador, new Date().toISOString());
}

async function registrarAuditoria(db: BancoCrm, entidade: string, id: string, acao: string, operador: string, quando: string) {
  await db.prepare("INSERT INTO whatsapp_crm_auditoria (id, entidade, entidade_id, acao, operador, criada_em) VALUES (?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), entidade, id, acao, operador, quando).run();
}

export async function auditoriaCrm(modo: ModoCrm) {
  const db = await bancoParaModo(modo);
  const { results } = await db.prepare(`SELECT entidade, entidade_id AS entidadeId, acao, operador, criada_em AS criadaEm
    FROM whatsapp_crm_auditoria WHERE entidade = 'conversa' ORDER BY criada_em DESC LIMIT 100`).all<{
      entidade: string; entidadeId: string; acao: string; operador: string; criadaEm: string;
    }>();
  return results;
}

export async function detalharConversaCrm(modo: ModoCrm, id: string) {
  const db = await bancoParaModo(modo);
  const conversa = await db.prepare(`${SELECT_CONVERSAS} WHERE fila.id = ?`).bind(CANAL_DEMO, Number(modo === "demo"), id).first<Conversa>();
  if (!conversa) throw new ErroCrm(404, "Conversa não encontrada.");
  const [historico, pedidos] = await Promise.all([
    db.prepare(`SELECT id, tipo, texto, criada_em AS criadaEm,
      CASE WHEN id GLOB 'celular:*' THEN 'celular' ELSE NULL END AS origem
      FROM whatsapp_crm_mensagens WHERE conversa_id = ? AND estado_envio = 'registrada'
      ORDER BY criada_em DESC, tipo = 'saida' DESC, id DESC LIMIT 200`).bind(id).all<Mensagem>(),
    conversa.pedidoId ? consultarPedidos(db, modo, conversa.unidade, "id", conversa.pedidoId) : [],
  ]);
  return { conversa: rotularConversa(conversa), mensagens: historico.results.reverse(), pedido: pedidos[0] ?? null };
}

type PedidoCrm = { id: string; codigo: string; unidade: string; modo: string; totalCentavos: number; status: string; criadoEm: string };

const PEDIDOS_DEMO = [
  { id: "demo-nacoes", codigo: "UF01", unidade: "nacoes", modo: "casa", totalCentavos: 4590, status: "atendimento" },
  { id: "demo-fatima", codigo: "UF02", unidade: "fatima", modo: "retirar", totalCentavos: 3290, status: "nova" },
  { id: "demo-itacolomi", codigo: "UF03", unidade: "itacolomi", modo: "retirar", totalCentavos: 5790, status: "concluida" },
];

async function consultarPedidos(db: BancoCrm, modo: ModoCrm, unidade: string, campo: "id" | "codigo", valor: string): Promise<PedidoCrm[]> {
  if (modo === "demo") {
    return PEDIDOS_DEMO.filter((pedido) => pedido.unidade === unidade && pedido[campo] === valor)
      .map((pedido) => ({ ...pedido, criadoEm: "" }));
  }
  const existe = await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'pre_venda'").first();
  if (!existe) return [];
  const limite = new Date(Date.now() - RETENCAO_DIAS * DIA).toISOString();
  const { results } = await db.prepare(`SELECT id, codigo, unidade, modo, total_centavos AS totalCentavos,
    status, criado_em AS criadoEm FROM pre_venda WHERE unidade = ? AND ${campo} = ? AND criado_em >= ?
    ORDER BY criado_em DESC LIMIT 20`).bind(unidade, valor, limite).all<PedidoCrm>();
  return results;
}

async function conversaParaEditar(db: BancoCrm, modo: ModoCrm, id: string) {
  const conversa = await db.prepare(`SELECT c.canal, c.telefone, c.unidade, c.ultima_entrada_em AS ultimaEntradaEm, a.responsavel,
    COALESCE((SELECT i.bsuid FROM whatsapp_crm_identidades i WHERE i.conversa_id = c.id ORDER BY i.bsuid LIMIT 1), '') AS bsuid
    FROM whatsapp_crm_conversas c LEFT JOIN whatsapp_crm_atendimento a ON a.conversa_id = c.id
    WHERE c.id = ? AND (c.canal = ?) = ?`).bind(id, CANAL_DEMO, Number(modo === "demo"))
    .first<{ canal: string; telefone: string; bsuid: string; unidade: string; ultimaEntradaEm: string; responsavel: string | null }>();
  if (!conversa) throw new ErroCrm(404, "Conversa não encontrada.");
  return conversa;
}

export async function buscarPedidosCrm(modo: ModoCrm, id: string, codigo: string) {
  const db = await bancoParaModo(modo);
  const conversa = await conversaParaEditar(db, modo, id);
  return consultarPedidos(db, modo, conversa.unidade, "codigo", codigo);
}

type AcaoCrm =
  | { acao: "status"; valor: EstadoCrm }
  | { acao: "ler" | "nota"; valor: string }
  | { acao: "assumir" | "liberar" }
  | { acao: "transferir" | "vincular_pedido"; valor: string }
  | { acao: "responder"; valor: string; solicitacaoId: string };

export async function alterarConversaCrm(modo: ModoCrm, id: string, pedido: AcaoCrm, usuario: string) {
  const db = await bancoParaModo(modo);
  const conversa = await conversaParaEditar(db, modo, id);
  const agora = new Date().toISOString();
  const emOutraConta = conversa.responsavel && conversa.responsavel !== usuario;
  const contaInativa = pedido.acao === "assumir" && emOutraConta &&
    !operadoresStaff().some((operador) => operador.usuario === conversa.responsavel);
  if (emOutraConta && !contaInativa && !["ler", "nota"].includes(pedido.acao)) throw atendimentoOcupado();

  switch (pedido.acao) {
    case "assumir":
      await assumirCrm(db, id, usuario, contaInativa ? conversa.responsavel : null);
      await db.prepare(`UPDATE whatsapp_crm_conversas SET status = 'em_atendimento' WHERE id = ? AND status = 'novo'
        AND EXISTS (SELECT 1 FROM whatsapp_crm_atendimento WHERE conversa_id = ? AND responsavel = ?)`).bind(id, id, usuario).run();
      return;
    case "liberar":
    case "transferir": {
      const responsavel = pedido.acao === "transferir" ? pedido.valor : null;
      const resultado = await db.prepare(`UPDATE whatsapp_crm_atendimento SET responsavel = ?
        WHERE conversa_id = ? AND responsavel = ? AND NOT EXISTS (SELECT 1 FROM whatsapp_crm_mensagens
        WHERE conversa_id = ? AND estado_envio = 'enviando' AND criada_em > ?)`).bind(
        responsavel, id, usuario, id, new Date(Date.now() - 30_000).toISOString(),
      ).run();
      if (!resultado.meta.changes) throw new ErroCrm(409, "Assuma a conversa e aguarde o envio em andamento antes de trocar o responsável.");
      return;
    }
    case "vincular_pedido": {
      const vinculo = pedido.valor ? (await consultarPedidos(db, modo, conversa.unidade, "id", pedido.valor))[0] : null;
      if (pedido.valor && !vinculo) throw new ErroCrm(404, "Pedido não encontrado nesta unidade.");
      const resultado = await db.prepare(`INSERT INTO whatsapp_crm_atendimento (conversa_id, pedido_id) VALUES (?, ?)
        ON CONFLICT(conversa_id) DO UPDATE SET pedido_id = excluded.pedido_id
        WHERE responsavel IS NULL OR responsavel = ?`).bind(id, vinculo?.id ?? null, usuario).run();
      if (!resultado.meta.changes) throw atendimentoOcupado();
      return;
    }
    case "ler":
      await db.prepare("UPDATE whatsapp_crm_conversas SET nao_lidas = 0 WHERE id = ? AND ultima_entrada_em <= ?")
        .bind(id, pedido.valor).run();
      return;
    case "status": {
      const resultado = await db.prepare(`UPDATE whatsapp_crm_conversas SET status = ?, atualizado_em = MAX(atualizado_em, ?)
        WHERE id = ? AND NOT EXISTS (SELECT 1 FROM whatsapp_crm_atendimento WHERE conversa_id = ? AND responsavel != ?)`)
        .bind(pedido.valor, agora, id, id, usuario).run();
      if (!resultado.meta.changes) throw atendimentoOcupado();
      return;
    }
    case "nota":
      await db.batch([
        db.prepare(`INSERT INTO whatsapp_crm_mensagens (id, conversa_id, tipo, texto, criada_em)
          VALUES (?, ?, 'nota', ?, ?)`).bind(crypto.randomUUID(), id, pedido.valor, agora),
        db.prepare("UPDATE whatsapp_crm_conversas SET atualizado_em = MAX(atualizado_em, ?) WHERE id = ?").bind(agora, id),
      ]);
      return;
    case "responder":
      await responderCrm(db, modo, id, conversa, pedido, agora, usuario);
  }
}

async function assumirCrm(db: BancoCrm, id: string, usuario: string, contaInativa: string | null = null) {
  const resultado = await db.prepare(`INSERT INTO whatsapp_crm_atendimento (conversa_id, responsavel) VALUES (?, ?)
    ON CONFLICT(conversa_id) DO UPDATE SET responsavel = excluded.responsavel
    WHERE responsavel IS NULL OR responsavel = excluded.responsavel OR responsavel = ?`).bind(id, usuario, contaInativa).run();
  if (!resultado.meta.changes) throw atendimentoOcupado();
}

function atendimentoOcupado() {
  return new ErroCrm(409, "Outra pessoa assumiu esta conversa. Atualize a fila ou peça a transferência.");
}

async function responderCrm(
  db: BancoCrm,
  modo: ModoCrm,
  id: string,
  conversa: { telefone: string; bsuid: string; canal: string; ultimaEntradaEm: string },
  pedido: Extract<AcaoCrm, { acao: "responder" }>,
  agora: string,
  usuario: string,
) {
  const mensagem = `saida:${id}:${pedido.solicitacaoId}`;
  const anterior = await db.prepare("SELECT texto, estado_envio FROM whatsapp_crm_mensagens WHERE id = ?")
    .bind(mensagem).first<{ texto: string; estado_envio: string }>();
  if (anterior?.estado_envio === "registrada" && anterior.texto === pedido.valor) return;
  if (anterior) throw envioIncerto();
  if (!conversa.ultimaEntradaEm || Date.parse(agora) - Date.parse(conversa.ultimaEntradaEm) >= DIA) {
    throw new ErroCrm(409, "A janela de 24 horas do WhatsApp encerrou. Aguarde uma nova mensagem do cliente.");
  }
  if (!envioCrmDisponivel(modo)) throw new ErroCrm(503, "Envio indisponível. Confira o token do WhatsApp Business.");

  await assumirCrm(db, id, usuario);
  const reserva = await db.prepare(`INSERT INTO whatsapp_crm_mensagens
    (id, conversa_id, tipo, texto, criada_em, estado_envio)
    SELECT ?, ?, 'saida', ?, ?, 'enviando' WHERE EXISTS (
      SELECT 1 FROM whatsapp_crm_atendimento WHERE conversa_id = ? AND responsavel = ?)
    AND NOT EXISTS (SELECT 1 FROM whatsapp_crm_mensagens WHERE conversa_id = ? AND estado_envio = 'enviando' AND criada_em > ?)
    ON CONFLICT(id) DO NOTHING`).bind(
    mensagem, id, pedido.valor, agora, id, usuario, id, new Date(Date.now() - 30_000).toISOString(),
  ).run();
  if (!reserva.meta.changes) throw new ErroCrm(409, "Há um envio em andamento ou o responsável mudou. Confira a conversa antes de tentar de novo.");

  if (modo === "real") {
    const resultado = await sendWhatsAppText(conversa.canal, conversa.telefone || conversa.bsuid, pedido.valor).catch(() => null);
    if (!resultado || (resultado.ok === false && /^graph_5/.test(resultado.error))) throw envioIncerto();
    if (!resultado.ok) {
      await db.prepare("DELETE FROM whatsapp_crm_mensagens WHERE id = ?").bind(mensagem).run();
      throw new ErroCrm(502, "O WhatsApp recusou o envio. Confira a configuração e tente novamente.");
    }
  }

  try {
    await db.batch([
      db.prepare("UPDATE whatsapp_crm_mensagens SET estado_envio = 'registrada' WHERE id = ?").bind(mensagem),
      db.prepare(`UPDATE whatsapp_crm_conversas SET atualizado_em = MAX(atualizado_em, ?),
        status = CASE WHEN status = 'novo' THEN 'em_atendimento' ELSE status END WHERE id = ?`).bind(agora, id),
    ]);
  } catch {
    throw envioIncerto();
  }
}

function envioIncerto() {
  return new ErroCrm(409, "Envio sem confirmação. Confira a conversa no WhatsApp antes de reenviar.");
}
