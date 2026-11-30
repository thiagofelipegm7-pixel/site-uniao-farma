import { banco } from "../../../estoque-fonte";
import type { Banco as BancoCompleto } from "../../../nomes-corrigidos";
import { garantirColunasEdicao, validarAutor } from "../../../pedido-edicao";

export const dynamic = "force-dynamic";
const SEM_CACHE = { "cache-control": "no-store" };

type Statement = {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
type Banco = { exec(sql: string): Promise<unknown>; prepare(sql: string): Statement };
type EstadoItem = "pendente" | "separado" | "indisponivel" | "substituido";
type ItemSeparacao = { estado: EstadoItem; nota: string };
type Etapa = "pendente" | "separando" | "aguardando_cliente" | "pronto" | "em_entrega" | "aguardando_retirada" | "entregue" | "retirado";
type LinhaPedido = { id: string; modo: string; status: string; itens_json: string; editado_em: string | null };
type LinhaLogistica = { pre_venda_id: string; etapa: Etapa; itens_json: string; responsavel: string | null; atualizado_em: string; historico_json: string };

const ETAPAS = new Set<Etapa>(["pendente", "separando", "aguardando_cliente", "pronto", "em_entrega", "aguardando_retirada", "entregue", "retirado"]);
const ESTADOS_ITEM = new Set<EstadoItem>(["pendente", "separado", "indisponivel", "substituido"]);
const ERRO = (erro: string, status = 400) => Response.json({ ok: false, erro }, { status, headers: SEM_CACHE });

async function preparar(db: Banco) {
  await db.exec("CREATE TABLE IF NOT EXISTS pedido_logistica (pre_venda_id TEXT PRIMARY KEY, etapa TEXT NOT NULL DEFAULT 'pendente', itens_json TEXT NOT NULL DEFAULT '[]', responsavel TEXT, atualizado_em TEXT NOT NULL, historico_json TEXT NOT NULL DEFAULT '[]')");
}

function lerItensJson(texto: string): Array<{ nome: string; quantidade: number }> {
  try {
    const itens: unknown = JSON.parse(texto);
    if (!Array.isArray(itens) || itens.length > 40) return [];
    return itens.filter((item): item is { nome: string; quantidade: number } => Boolean(
      item && typeof item.nome === "string" && Number.isInteger(item.quantidade) && item.quantidade > 0,
    ));
  } catch {
    return [];
  }
}

function lerHistorico(texto: string): Array<{ etapa: Etapa; em: string; por: string }> {
  try {
    const dados: unknown = JSON.parse(texto);
    if (!Array.isArray(dados)) return [];
    return dados.filter((x): x is { etapa: Etapa; em: string; por: string } => Boolean(
      x && ETAPAS.has(x.etapa) && typeof x.em === "string" && typeof x.por === "string",
    )).slice(-30);
  } catch {
    return [];
  }
}

/** Atualiza a checklist e a etapa da separação. A sessão interna é protegida pelo middleware do painel. */
export async function PATCH(request: Request) {
  const corpo = await request.json().catch(() => null) as {
    id?: unknown;
    etapa?: unknown;
    itens?: unknown;
    responsavel?: unknown;
    atualizadoEm?: unknown;
    pedidoEditadoEm?: unknown;
  } | null;
  const id = typeof corpo?.id === "string" ? corpo.id.trim() : "";
  const etapa = corpo?.etapa as Etapa;
  const responsavel = validarAutor(corpo?.responsavel);
  const itensEntrada = corpo?.itens;
  if (!/^[0-9a-f-]{36}$/i.test(id) || !ETAPAS.has(etapa) || !responsavel || !Array.isArray(itensEntrada) || itensEntrada.length > 40) return ERRO("pedido_invalido");

  const db = banco() as Banco | null;
  if (!db) return ERRO("sem_banco", 503);
  await preparar(db);
  await garantirColunasEdicao(db as unknown as BancoCompleto);
  const pedido = await db.prepare("SELECT id, modo, status, itens_json, editado_em FROM pre_venda WHERE id = ?").bind(id).first<LinhaPedido>();
  if (!pedido) return ERRO("nao_encontrado", 404);
  if (pedido.status === "cancelada") return ERRO("pedido_encerrado", 409);
  const editadoEm = typeof pedido.editado_em === "string" ? pedido.editado_em : null;
  if ((typeof corpo?.pedidoEditadoEm === "string" ? corpo.pedidoEditadoEm : null) !== editadoEm) return ERRO("pedido_alterado", 409);
  const anterior = await db.prepare("SELECT pre_venda_id, etapa, itens_json, responsavel, atualizado_em, historico_json FROM pedido_logistica WHERE pre_venda_id = ?").bind(id).first<LinhaLogistica>();
  const etapaAnterior = anterior && ETAPAS.has(anterior.etapa) ? anterior.etapa : "pendente";
  const transicoes: Record<Etapa, Etapa[]> = {
    pendente: ["pendente", "separando", "pronto"],
    separando: ["pendente", "separando", "aguardando_cliente", "pronto"],
    aguardando_cliente: ["aguardando_cliente", "separando"],
    pronto: ["pronto", "separando", ...(pedido.modo === "casa" ? ["em_entrega" as Etapa] : ["aguardando_retirada" as Etapa])],
    em_entrega: ["em_entrega", "entregue"],
    aguardando_retirada: ["aguardando_retirada", "retirado"],
    entregue: ["entregue"],
    retirado: ["retirado"],
  };
  if (!transicoes[etapaAnterior].includes(etapa)) return ERRO("etapa_invalida", 409);

  const produtos = lerItensJson(pedido.itens_json);
  if (!produtos.length || produtos.length !== itensEntrada.length) return ERRO("itens_alterados", 409);
  const itens: ItemSeparacao[] = [];
  for (const bruto of itensEntrada) {
    const linha = bruto as Partial<ItemSeparacao> | null;
    if (!linha || !ESTADOS_ITEM.has(linha.estado as EstadoItem) || typeof linha.nota !== "string" || linha.nota.length > 160) return ERRO("item_invalido");
    const nota = linha.nota.trim();
    if ((linha.estado === "indisponivel" || linha.estado === "substituido") && nota.length < 2) return ERRO("informe_falta");
    itens.push({ estado: linha.estado as EstadoItem, nota });
  }

  if (etapa === "pronto" && itens.some((item) => item.estado !== "separado" && item.estado !== "substituido")) return ERRO("separacao_incompleta");
  if (etapa === "pendente" && itens.some((item) => item.estado !== "pendente")) return ERRO("limpe_separacao");
  if (["em_entrega", "aguardando_retirada", "entregue", "retirado"].includes(etapa) && itens.some((item) => item.estado !== "separado" && item.estado !== "substituido")) return ERRO("separacao_incompleta");
  if (etapa === "aguardando_cliente" && !itens.some((item) => item.estado === "indisponivel")) return ERRO("sem_item_indisponivel");
  if (etapa === "em_entrega" && pedido.modo !== "casa") return ERRO("etapa_invalida", 409);
  if (etapa === "aguardando_retirada" && pedido.modo !== "retirar") return ERRO("etapa_invalida", 409);
  if (etapa === "entregue" && pedido.modo !== "casa") return ERRO("etapa_invalida", 409);
  if (etapa === "retirado" && pedido.modo !== "retirar") return ERRO("etapa_invalida", 409);

  const agora = new Date().toISOString();
  const versao = typeof corpo?.atualizadoEm === "string" ? corpo.atualizadoEm : "";
  const historico = lerHistorico(anterior?.historico_json ?? "[]");
  if (etapa !== (anterior?.etapa ?? "pendente")) historico.push({ etapa, em: agora, por: responsavel });
  const valores = [etapa, JSON.stringify(itens), responsavel, agora, JSON.stringify(historico.slice(-30)), id];

  if (anterior) {
    if (!versao || versao !== anterior.atualizado_em) return ERRO("pedido_alterado", 409);
    const salvo = await db.prepare("UPDATE pedido_logistica SET etapa = ?, itens_json = ?, responsavel = ?, atualizado_em = ?, historico_json = ? WHERE pre_venda_id = ? AND atualizado_em = ?")
      .bind(etapa, JSON.stringify(itens), responsavel, agora, JSON.stringify(historico.slice(-30)), id, versao).run();
    if (!salvo.meta?.changes) return ERRO("pedido_alterado", 409);
  } else {
    await db.prepare("INSERT INTO pedido_logistica (etapa, itens_json, responsavel, atualizado_em, historico_json, pre_venda_id) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(...valores).run();
  }
  return Response.json({ ok: true, atualizadoEm: agora, etapa, itens, responsavel, historico: historico.slice(-30) }, { headers: SEM_CACHE });
}
