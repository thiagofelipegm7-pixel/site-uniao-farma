import { banco } from "../../../estoque-fonte";
import type { Banco } from "../../../nomes-corrigidos";
import { lerTemasAtendente } from "../../../atendente-temas-uso";
import { ROTULOS_TEMAS } from "../../../atendente-extras";

export const dynamic = "force-dynamic";
const SEM_CACHE = { "cache-control": "no-store" };

type Aviso = {
  id: number;
  produto: string;
  slug: string | null;
  nome: string | null;
  whatsapp: string | null;
  criado_em: string;
  consentido_em: string | null;
  notificado: number | null;
  cancelado: number | null;
};

/** Lista avisos pendentes e os temas do atendente. Só equipe logada (middleware). Não monta link de WhatsApp. */
export async function GET() {
  const [temas7, temas30] = await Promise.all([lerTemasAtendente(7), lerTemasAtendente(30)]);
  const temas = (temas7 ?? []).reduce<Record<string, number>>((acc, linha) => {
    acc[linha.tema] = (acc[linha.tema] ?? 0) + linha.n;
    return acc;
  }, {});
  const temasMes = (temas30 ?? []).reduce<Record<string, number>>((acc, linha) => {
    acc[linha.tema] = (acc[linha.tema] ?? 0) + linha.n;
    return acc;
  }, {});
  const painelTemas = Object.entries(temas)
    .map(([tema, n]) => ({ tema, rotulo: ROTULOS_TEMAS[tema] ?? tema, n }))
    .sort((a, b) => b.n - a.n);
  const painelMes = Object.entries(temasMes)
    .map(([tema, n]) => ({ tema, rotulo: ROTULOS_TEMAS[tema] ?? tema, n }))
    .sort((a, b) => b.n - a.n);

  const db = banco() as Banco | null;
  let avisos: Aviso[] = [];
  let tabela = true;
  if (!db) {
    return Response.json({ ok: false, erro: "sem_banco", avisos: [], temas: painelTemas, temasMes: painelMes, tabela: false }, { status: 503, headers: SEM_CACHE });
  }
  try {
    const r = await db
      .prepare(
        "SELECT id, produto, slug, nome, whatsapp, criado_em, consentido_em, notificado, cancelado FROM avise_me WHERE COALESCE(cancelado, 0) = 0 AND COALESCE(notificado, 0) = 0 AND whatsapp IS NOT NULL AND trim(whatsapp) != '' ORDER BY criado_em DESC LIMIT 200",
      )
      .bind()
      .all<Aviso>();
    avisos = r.results ?? [];
  } catch {
    tabela = false;
  }
  return Response.json({ ok: true, avisos, temas: painelTemas, temasMes: painelMes, tabela }, { headers: SEM_CACHE });
}

/** Marca o aviso como já falado com o cliente ou cancelado. O site não envia a mensagem. */
export async function PATCH(request: Request) {
  const corpo = (await request.json().catch(() => null)) as { id?: unknown; acao?: unknown } | null;
  const id = typeof corpo?.id === "number" ? corpo.id : typeof corpo?.id === "string" ? Number(corpo.id) : NaN;
  const acao = corpo?.acao;
  if (!Number.isInteger(id) || id <= 0 || (acao !== "avisado" && acao !== "cancelado")) {
    return Response.json({ ok: false, erro: "pedido_invalido" }, { status: 400, headers: SEM_CACHE });
  }
  const db = banco() as Banco | null;
  if (!db) return Response.json({ ok: false, erro: "sem_banco" }, { status: 503, headers: SEM_CACHE });
  const coluna = acao === "avisado" ? "notificado" : "cancelado";
  try {
    const r = await db.prepare(`UPDATE avise_me SET ${coluna} = 1 WHERE id = ?`).bind(id).run();
    const mudou = (r as { meta?: { changes?: number } } | null)?.meta?.changes ?? 0;
    if (!mudou) return Response.json({ ok: false, erro: "nao_encontrado" }, { status: 404, headers: SEM_CACHE });
  } catch {
    return Response.json({ ok: false, erro: "sem_tabela" }, { status: 503, headers: SEM_CACHE });
  }
  return Response.json({ ok: true }, { headers: SEM_CACHE });
}
