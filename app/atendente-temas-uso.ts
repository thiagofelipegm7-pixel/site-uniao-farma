import * as cloudflare from "cloudflare:workers";
import { TEMAS_PERMITIDOS } from "./atendente-extras";

/**
 * Conta temas do atendente para o painel interno.
 * Guarda só dia, tema fechado e quantidade: nada de texto, CPF, telefone ou IP.
 */
type Banco = {
  prepare(consulta: string): { bind(...valores: unknown[]): { run(): Promise<unknown>; all<T = unknown>(): Promise<{ results?: T[] }> } };
};

let tabelaPronta = false;

function banco(): Banco | undefined {
  try {
    return (cloudflare.env as { DB?: Banco }).DB;
  } catch {
    return undefined;
  }
}

async function garantirTabela(db: Banco) {
  if (tabelaPronta) return;
  await db
    .prepare("CREATE TABLE IF NOT EXISTS atendente_temas (dia TEXT NOT NULL, tema TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (dia, tema))")
    .bind()
    .run();
  tabelaPronta = true;
}

function diaDeBrasilia(agora = Date.now()) {
  return new Date(agora - 3 * 3_600_000).toISOString().slice(0, 10);
}

async function gravar(temas: string[]) {
  try {
    const db = banco();
    if (!db) return;
    const unicos = [...new Set(temas)].filter((t) => TEMAS_PERMITIDOS.has(t)).slice(0, 8);
    if (unicos.length === 0) return;
    await garantirTabela(db);
    const dia = diaDeBrasilia();
    for (const tema of unicos) {
      await db
        .prepare("INSERT INTO atendente_temas (dia, tema, n) VALUES (?, ?, 1) ON CONFLICT(dia, tema) DO UPDATE SET n = n + 1")
        .bind(dia, tema)
        .run();
    }
  } catch {
    // contador é opcional
  }
}

export function registrarTemasAtendente(temas: string[]) {
  const promessa = gravar(temas);
  try {
    const wu = (cloudflare as unknown as { waitUntil?: (p: Promise<unknown>) => void }).waitUntil;
    if (typeof wu === "function") wu(promessa);
  } catch {
    // segue em segundo plano
  }
}

export async function lerTemasAtendente(dias: number): Promise<{ dia: string; tema: string; n: number }[] | null> {
  try {
    const db = banco();
    if (!db) return null;
    await garantirTabela(db);
    const desde = diaDeBrasilia(Date.now() - (dias - 1) * 86_400_000);
    const r = await db
      .prepare("SELECT dia, tema, n FROM atendente_temas WHERE dia >= ? ORDER BY n DESC, tema ASC")
      .bind(desde)
      .all<{ dia: string; tema: string; n: number }>();
    return r.results ?? [];
  } catch {
    return null;
  }
}
