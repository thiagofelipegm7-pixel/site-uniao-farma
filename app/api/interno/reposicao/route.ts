import { banco } from "../../../estoque-fonte";

export const dynamic = "force-dynamic";
const SEM_CACHE = { "cache-control": "no-store" };

type Statement = {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
type Banco = { exec(sql: string): Promise<unknown>; prepare(sql: string): Statement };

async function preparar(db: Banco) {
  await db.exec("CREATE TABLE IF NOT EXISTS estoque_reposicao_config (chave TEXT PRIMARY KEY, fornecedor TEXT NOT NULL DEFAULT '', prazo_dias INTEGER NOT NULL DEFAULT 7, unidades_em_transito INTEGER NOT NULL DEFAULT 0, multiplo_compra INTEGER NOT NULL DEFAULT 1, atualizado_em TEXT NOT NULL)");
}

/** Dados de compra por produto para a sugestão interna. Não envia pedidos aos fornecedores. */
export async function GET() {
  const db = banco() as Banco | null;
  if (!db) return Response.json({ ok: false, erro: "sem_banco" }, { status: 503, headers: SEM_CACHE });
  await preparar(db);
  const { results } = await db.prepare("SELECT chave, fornecedor, prazo_dias AS prazoDias, unidades_em_transito AS unidadesEmTransito, multiplo_compra AS multiploCompra, atualizado_em AS atualizadoEm FROM estoque_reposicao_config ORDER BY chave").bind().all<{
    chave: string; fornecedor: string; prazoDias: number; unidadesEmTransito: number; multiploCompra: number; atualizadoEm: string;
  }>();
  const config = Object.fromEntries(results.map((item) => [item.chave, {
    fornecedor: item.fornecedor,
    prazoDias: item.prazoDias,
    unidadesEmTransito: item.unidadesEmTransito,
    multiploCompra: item.multiploCompra,
    atualizadoEm: item.atualizadoEm,
  }]));
  return Response.json({ ok: true, config }, { headers: SEM_CACHE });
}

/** Salva parâmetros logísticos manuais por produto. */
export async function PUT(request: Request) {
  const corpo = await request.json().catch(() => null) as {
    chave?: unknown; fornecedor?: unknown; prazoDias?: unknown; unidadesEmTransito?: unknown; multiploCompra?: unknown;
  } | null;
  const chave = typeof corpo?.chave === "string" ? corpo.chave.trim() : "";
  const fornecedor = typeof corpo?.fornecedor === "string" ? corpo.fornecedor.replace(/\s+/g, " ").trim().slice(0, 100) : "";
  const prazoDias = corpo?.prazoDias;
  const unidadesEmTransito = corpo?.unidadesEmTransito;
  const multiploCompra = corpo?.multiploCompra;
  const inteiro = (valor: unknown, minimo: number, maximo: number): valor is number => Number.isInteger(valor) && Number(valor) >= minimo && Number(valor) <= maximo;
  if (!chave || chave.length > 120 || !inteiro(prazoDias, 0, 120) || !inteiro(unidadesEmTransito, 0, 100_000) || !inteiro(multiploCompra, 1, 10_000)) {
    return Response.json({ ok: false, erro: "dados_invalidos" }, { status: 400, headers: SEM_CACHE });
  }
  const db = banco() as Banco | null;
  if (!db) return Response.json({ ok: false, erro: "sem_banco" }, { status: 503, headers: SEM_CACHE });
  await preparar(db);
  const atualizadoEm = new Date().toISOString();
  await db.prepare("INSERT INTO estoque_reposicao_config (chave, fornecedor, prazo_dias, unidades_em_transito, multiplo_compra, atualizado_em) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(chave) DO UPDATE SET fornecedor = excluded.fornecedor, prazo_dias = excluded.prazo_dias, unidades_em_transito = excluded.unidades_em_transito, multiplo_compra = excluded.multiplo_compra, atualizado_em = excluded.atualizado_em")
    .bind(chave, fornecedor, prazoDias, unidadesEmTransito, multiploCompra, atualizadoEm).run();
  return Response.json({ ok: true, atualizadoEm }, { headers: SEM_CACHE });
}
