import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const metricHits = sqliteTable("metric_hits", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  day: text("day").notNull(),
  stage: text("stage").notNull(),
  unit: text("unit"),
  intent: text("intent"),
  source: text("source"),
  createdAt: text("created_at").notNull(),
});

export const webhookMessages = sqliteTable("webhook_messages", {
  wamid: text("wamid").primaryKey(),
  receivedAt: text("received_at").notNull(),
});

export const webhookEvents = sqliteTable("webhook_events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  at: text("at").notNull(),
  unit: text("unit").notNull(),
  type: text("type").notNull(),
  source: text("source").notNull(),
});

export const banners = sqliteTable("banners", {
  id: text("id").primaryKey(),
  url: text("url").notNull(),
  atualizado: text("atualizado").notNull(),
});

export const aviseMe = sqliteTable("avise_me", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  produto: text("produto").notNull(),
  slug: text("slug"),
  nome: text("nome"),
  whatsapp: text("whatsapp"),
  email: text("email"),
  consentidoEm: text("consentido_em"),
  criadoEm: text("criado_em").notNull(),
  notificado: integer("notificado").default(0),
  cancelado: integer("cancelado").default(0),
});

export const atendenteTemas = sqliteTable("atendente_temas", {
  dia: text("dia").notNull(),
  tema: text("tema").notNull(),
  n: integer("n").notNull(),
});

export const pedidos = sqliteTable("pedidos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  clienteId: text("cliente_id").notNull(),
  itens: text("itens").notNull(),
  total: text("total"),
  criadoEm: text("criado_em").notNull(),
});
