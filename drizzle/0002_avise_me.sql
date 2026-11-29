-- Avisos de "Avise-me quando chegar" do atendente (nome + WhatsApp + consentimento LGPD).
-- A tabela existia só no schema TypeScript, sem migração. Não aplicar em produção sem o OK do Thiago.
CREATE TABLE IF NOT EXISTS `avise_me` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`produto` text NOT NULL,
	`slug` text,
	`nome` text,
	`whatsapp` text,
	`email` text,
	`consentido_em` text,
	`criado_em` text NOT NULL,
	`notificado` integer DEFAULT 0,
	`cancelado` integer DEFAULT 0
);
