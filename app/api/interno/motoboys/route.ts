import { banco } from "../../../estoque-fonte";
import type { FormaCobranca, LoteMotoboy, Motoboy, ParadaLote, StatusLote } from "../../../motoboy-proprio";

export const dynamic = "force-dynamic";
const SEM_CACHE = { "cache-control": "no-store" };

type Statement = {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
type Banco = { exec(sql: string): Promise<unknown>; prepare(sql: string): Statement };

type LinhaMotoboy = {
  id: string;
  nome: string;
  telefone: string;
  placa: string;
  ativo: number;
  criado_em: string;
};

type LinhaLote = {
  id: string;
  motoboy_id: string;
  motoboy_nome: string;
  bairro_grupo: string;
  status: StatusLote;
  saida_em: string;
  retorno_em: string | null;
  paradas_json: string;
  acertado: number;
  observacao_acerto: string;
};

const FORMAS = new Set<FormaCobranca>(["pago", "maquininha", "dinheiro", "pix_entrega"]);
const ID_VALIDO = /^[0-9a-f-]{36}$/i;

const json = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: SEM_CACHE });
const falha = (erro: string, mensagem: string, status = 400) => json({ ok: false, erro, mensagem }, status);
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

let tabelasProntas = false;

async function preparar(db: Banco) {
  if (tabelasProntas) return;
  await db.exec(
    "CREATE TABLE IF NOT EXISTS motoboy_proprio (id TEXT PRIMARY KEY, nome TEXT NOT NULL, telefone TEXT NOT NULL, placa TEXT NOT NULL DEFAULT '', ativo INTEGER NOT NULL DEFAULT 1, criado_em TEXT NOT NULL)",
  );
  await db.exec(
    "CREATE TABLE IF NOT EXISTS motoboy_lote (id TEXT PRIMARY KEY, motoboy_id TEXT NOT NULL, motoboy_nome TEXT NOT NULL, bairro_grupo TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'em_rota', saida_em TEXT NOT NULL, retorno_em TEXT, paradas_json TEXT NOT NULL, acertado INTEGER NOT NULL DEFAULT 0, observacao_acerto TEXT NOT NULL DEFAULT '')",
  );
  await db.exec("CREATE INDEX IF NOT EXISTS motoboy_lote_saida_em ON motoboy_lote (saida_em DESC)");
  tabelasProntas = true;
}

function motoboyPublico(l: LinhaMotoboy): Motoboy {
  return {
    id: l.id,
    nome: l.nome,
    telefone: l.telefone,
    placa: l.placa,
    ativo: Boolean(l.ativo),
    criadoEm: l.criado_em,
  };
}

function lerParadas(raw: string): ParadaLote[] {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is ParadaLote => Boolean(p && typeof p.endereco === "string"))
      .slice(0, 15)
      .map((p) => ({
        ...(typeof p.preVendaId === "string" && ID_VALIDO.test(p.preVendaId) ? { preVendaId: p.preVendaId } : {}),
        codigo: texto(p.codigo, 16),
        cliente: texto(p.cliente, 60),
        endereco: texto(p.endereco, 180),
        bairro: texto(p.bairro, 60),
        formaCobranca: FORMAS.has(p.formaCobranca) ? p.formaCobranca : "pago",
        valorCobrarCentavos: Number.isInteger(p.valorCobrarCentavos) && p.valorCobrarCentavos >= 0 ? p.valorCobrarCentavos : 0,
        trocoParaCentavos: Number.isInteger(p.trocoParaCentavos) && p.trocoParaCentavos >= 0 ? p.trocoParaCentavos : 0,
        entregue: Boolean(p.entregue),
      }));
  } catch {
    return [];
  }
}

function lotePublico(l: LinhaLote): LoteMotoboy {
  return {
    id: l.id,
    motoboyId: l.motoboy_id,
    motoboyNome: l.motoboy_nome,
    bairroGrupo: l.bairro_grupo,
    status: l.status === "concluido" || l.status === "cancelado" ? l.status : "em_rota",
    saidaEm: l.saida_em,
    retornoEm: l.retorno_em,
    paradas: lerParadas(l.paradas_json),
    acertado: Boolean(l.acertado),
    observacaoAcerto: l.observacao_acerto ?? "",
  };
}

async function avancarLogisticaPreVenda(
  db: Banco,
  preVendaId: string,
  deEtapa: string,
  paraEtapa: string,
  por: string,
  agora: string,
) {
  try {
    const row = await db
      .prepare("SELECT etapa, historico_json FROM pedido_logistica WHERE pre_venda_id = ?")
      .bind(preVendaId)
      .first<{ etapa: string; historico_json: string }>();
    if (!row || row.etapa !== deEtapa) return;
    let historico: Array<{ etapa: string; em: string; por: string }> = [];
    try {
      const parsed: unknown = JSON.parse(row.historico_json ?? "[]");
      if (Array.isArray(parsed)) historico = parsed;
    } catch { /* ignora histórico inválido */ }
    historico.push({ etapa: paraEtapa, em: agora, por: por.slice(0, 40) });
    await db
      .prepare("UPDATE pedido_logistica SET etapa = ?, atualizado_em = ?, historico_json = ? WHERE pre_venda_id = ? AND etapa = ?")
      .bind(paraEtapa, agora, JSON.stringify(historico.slice(-30)), preVendaId, deEtapa)
      .run();
  } catch { /* não bloqueia o lote se pedido_logistica não existir */ }
}

async function listarTudo(db: Banco) {
  const [m, l] = await Promise.all([
    db.prepare("SELECT * FROM motoboy_proprio ORDER BY ativo DESC, nome ASC").all<LinhaMotoboy>(),
    db.prepare("SELECT * FROM motoboy_lote ORDER BY saida_em DESC LIMIT 50").all<LinhaLote>(),
  ]);
  return {
    motoboys: m.results.map(motoboyPublico),
    lotes: l.results.map(lotePublico),
  };
}

export async function GET() {
  const db = banco() as Banco | null;
  if (!db) return falha("sem_banco", "Banco indisponível.", 503);
  await preparar(db);
  return json({ ok: true, ...(await listarTudo(db)) });
}

export async function POST(request: Request) {
  const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const acao = corpo?.acao;
  if (!corpo || typeof acao !== "string") return falha("pedido_invalido", "Pedido inválido.", 400);

  const db = banco() as Banco | null;
  if (!db) return falha("sem_banco", "Banco indisponível.", 503);
  await preparar(db);
  const agora = new Date().toISOString();

  if (acao === "salvar_motoboy") {
    const idBruto = texto(corpo.id, 36);
    const id = idBruto && ID_VALIDO.test(idBruto) ? idBruto : crypto.randomUUID();
    const nome = texto(corpo.nome, 60);
    const telefone = texto(corpo.telefone, 20);
    const placa = texto(corpo.placa, 12).toUpperCase();
    const ativo = corpo.ativo === undefined ? true : Boolean(corpo.ativo);
    if (nome.length < 2 || nome.length > 60) return falha("nome_invalido", "Informe o nome do motoboy (2 a 60 caracteres).", 400);
    if (telefone.replace(/\D/g, "").length < 8) return falha("telefone_invalido", "Informe um telefone válido para o motoboy.", 400);

    await db
      .prepare(
        "INSERT INTO motoboy_proprio (id, nome, telefone, placa, ativo, criado_em) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, telefone = excluded.telefone, placa = excluded.placa, ativo = excluded.ativo",
      )
      .bind(id, nome, telefone, placa, ativo ? 1 : 0, agora)
      .run();
    return json({ ok: true, ...(await listarTudo(db)) });
  }

  if (acao === "criar_lote") {
    const motoboyId = texto(corpo.motoboyId, 36);
    const bairroGrupo = texto(corpo.bairroGrupo, 60);
    const paradasBrutas = corpo.paradas;
    if (!ID_VALIDO.test(motoboyId)) return falha("motoboy_invalido", "Selecione um motoboy cadastrado.", 400);
    if (bairroGrupo.length < 2 || bairroGrupo.length > 60) return falha("bairro_invalido", "Informe o bairro ou região do lote.", 400);
    if (!Array.isArray(paradasBrutas) || paradasBrutas.length < 1 || paradasBrutas.length > 15) {
      return falha("paradas_invalidas", "Inclua entre 1 e 15 paradas no lote.", 400);
    }

    const motoboy = await db.prepare("SELECT * FROM motoboy_proprio WHERE id = ?").bind(motoboyId).first<LinhaMotoboy>();
    if (!motoboy || !motoboy.ativo) return falha("motoboy_inativo", "Motoboy não encontrado ou inativo.", 404);

    const paradas: ParadaLote[] = [];
    for (const item of paradasBrutas) {
      const p = item as Partial<ParadaLote> | null;
      const endereco = texto(p?.endereco, 180);
      const bairro = texto(p?.bairro, 60) || bairroGrupo;
      const forma = p?.formaCobranca;
      const valor = Number(p?.valorCobrarCentavos ?? 0);
      const troco = Number(p?.trocoParaCentavos ?? 0);
      if (endereco.length < 4 || !forma || !FORMAS.has(forma) || !Number.isInteger(valor) || valor < 0 || !Number.isInteger(troco) || troco < 0) {
        return falha("parada_invalida", "Confira endereço, forma de cobrança e valores das paradas.", 400);
      }
      const preVendaId = typeof p?.preVendaId === "string" && ID_VALIDO.test(p.preVendaId) ? p.preVendaId : undefined;
      paradas.push({
        ...(preVendaId ? { preVendaId } : {}),
        codigo: texto(p?.codigo, 16),
        cliente: texto(p?.cliente, 60),
        endereco,
        bairro,
        formaCobranca: forma,
        valorCobrarCentavos: valor,
        trocoParaCentavos: troco,
        entregue: false,
      });
    }

    const id = crypto.randomUUID();
    await db
      .prepare(
        "INSERT INTO motoboy_lote (id, motoboy_id, motoboy_nome, bairro_grupo, status, saida_em, retorno_em, paradas_json, acertado, observacao_acerto) VALUES (?, ?, ?, ?, 'em_rota', ?, NULL, ?, 0, '')",
      )
      .bind(id, motoboy.id, motoboy.nome, bairroGrupo, agora, JSON.stringify(paradas))
      .run();
    for (const parada of paradas) {
      if (parada.preVendaId) {
        await avancarLogisticaPreVenda(db, parada.preVendaId, "pronto", "em_entrega", `Lote ${motoboy.nome}`, agora);
      }
    }
    return json({ ok: true, ...(await listarTudo(db)) }, 201);
  }

  const loteId = texto(corpo.loteId, 36);
  if (!ID_VALIDO.test(loteId)) return falha("lote_invalido", "Lote inválido.", 400);
  const lote = await db.prepare("SELECT * FROM motoboy_lote WHERE id = ?").bind(loteId).first<LinhaLote>();
  if (!lote) return falha("nao_encontrado", "Lote não encontrado.", 404);

  if (acao === "atualizar_parada") {
    if (lote.status !== "em_rota") return falha("lote_encerrado", "Este lote já foi encerrado.", 409);
    const indice = Number(corpo.indice);
    const paradas = lerParadas(lote.paradas_json);
    if (!Number.isInteger(indice) || indice < 0 || indice >= paradas.length) return falha("parada_invalida", "Parada inválida.", 400);
    const entregue = Boolean(corpo.entregue);
    paradas[indice] = { ...paradas[indice], entregue };
    await db.prepare("UPDATE motoboy_lote SET paradas_json = ? WHERE id = ?").bind(JSON.stringify(paradas), loteId).run();
    if (entregue && paradas[indice].preVendaId) {
      await avancarLogisticaPreVenda(db, paradas[indice].preVendaId, "em_entrega", "entregue", `Lote ${lote.motoboy_nome}`, agora);
    }
    return json({ ok: true, ...(await listarTudo(db)) });
  }

  if (acao === "fechar_lote") {
    const status = corpo.status === "cancelado" ? "cancelado" : "concluido";
    const acertado = status === "concluido" ? Boolean(corpo.acertado) : false;
    const observacao = texto(corpo.observacaoAcerto, 200);
    await db
      .prepare("UPDATE motoboy_lote SET status = ?, retorno_em = ?, acertado = ?, observacao_acerto = ? WHERE id = ?")
      .bind(status, agora, acertado ? 1 : 0, observacao, loteId)
      .run();
    return json({ ok: true, ...(await listarTudo(db)) });
  }

  return falha("acao_invalida", "Ação inválida.", 400);
}
