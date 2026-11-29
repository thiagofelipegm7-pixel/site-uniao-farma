import { banco } from "../../../estoque-fonte";
import { criarLimitador } from "../../../busca-ia-nucleo";
import { validarPedidoAviseMe } from "../../../atendente-extras";
import type { Banco } from "../../../nomes-corrigidos";

export const dynamic = "force-dynamic";

const SEM_CACHE = { "cache-control": "no-store" };
const limitePorVisitante = criarLimitador(5, 600_000);
const limiteGeral = criarLimitador(80, 3_600_000);

/**
 * Pedido de "Avise-me quando chegar". Só produto permitido e esgotado, com consentimento explícito.
 * Não cria a tabela sozinha: a migração drizzle/0002_avise_me.sql precisa do OK do Thiago antes de ir para a produção.
 * Não envia WhatsApp.
 */
export async function POST(request: Request) {
  const visitante = request.headers.get("cf-connecting-ip") ?? "anonimo";
  if (!limitePorVisitante(visitante) || !limiteGeral("geral")) {
    return Response.json({ ok: false, erro: "limite" }, { status: 429, headers: SEM_CACHE });
  }
  if (Number(request.headers.get("content-length") || 0) > 1024) {
    return Response.json({ ok: false, erro: "grande" }, { status: 413, headers: SEM_CACHE });
  }
  let corpo: { slug?: unknown; nome?: unknown; whatsapp?: unknown; consentido?: unknown } = {};
  try {
    corpo = await request.json();
  } catch {
    return Response.json({ ok: false, erro: "pedido" }, { status: 400, headers: SEM_CACHE });
  }
  const validado = validarPedidoAviseMe({
    slug: typeof corpo.slug === "string" ? corpo.slug : "",
    nomeCliente: typeof corpo.nome === "string" ? corpo.nome : "",
    whatsapp: typeof corpo.whatsapp === "string" ? corpo.whatsapp : "",
    consentido: corpo.consentido === true,
  });
  if (!validado.ok) {
    const status = validado.erro === "medicamento" ? 403 : 400;
    return Response.json({ ok: false, erro: validado.erro }, { status, headers: SEM_CACHE });
  }

  const db = banco() as unknown as Banco | null;
  if (!db) return Response.json({ ok: false, erro: "indisponivel" }, { status: 503, headers: SEM_CACHE });
  const agora = new Date().toISOString();
  try {
    await db
      .prepare(
        "INSERT INTO avise_me (produto, slug, nome, whatsapp, consentido_em, criado_em, notificado, cancelado) VALUES (?, ?, ?, ?, ?, ?, 0, 0)",
      )
      .bind(validado.valor.produto, validado.valor.slug, validado.valor.nome, validado.valor.whatsapp, agora, agora)
      .run();
  } catch {
    return Response.json({ ok: false, erro: "sem_tabela" }, { status: 503, headers: SEM_CACHE });
  }
  return Response.json({ ok: true }, { headers: SEM_CACHE });
}
