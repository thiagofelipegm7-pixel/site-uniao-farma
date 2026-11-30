-- Contadores do painel de perguntas do atendente: só dia, tema fechado e quantidade.
-- Sem texto da conversa, CPF, telefone ou outro dado pessoal.
CREATE TABLE IF NOT EXISTS `atendente_temas` (
	`dia` text NOT NULL,
	`tema` text NOT NULL,
	`n` integer NOT NULL,
	PRIMARY KEY (`dia`, `tema`)
);
