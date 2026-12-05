import { banco } from "../../estoque-fonte";
import type { Banco as BancoCompleto } from "../../nomes-corrigidos";
import {
  corpoPreVendaGrandeDemais,
  permitirPreVenda,
  respostaLimitePreVenda,
  type BancoLimite,
} from "../../limite-visitante";
import { marcarCestaConvertida } from "../../cesta-esquecida";
import { gravarConsentimentoAvaliacao, validarConsentimentoAvaliacao } from "../../avaliacao-google";
import { gravarConsentimento, validarLembrete } from "../../recompra";
import { garantirColunasRetirada, telefoneDoAviso } from "../../retirada";
import { validarCliente } from "../../cliente-pedido";
import { eanDoSlug, taxaEntregaDoBairro } from "../../pedido-extras";

export const dynamic = "force-dynamic";

const SEM_CACHE = { "cache-control": "no-store" };
const UNIDADES = new Set(["fatima", "nacoes", "itacolomi"]);
const MODOS = new Set(["retirar", "casa"]);

type ItemEntrada = { nome?: unknown; quantidade?: unknown; precoCentavos?: unknown; slug?: unknown };
type Entrada = {
  requestId?: unknown;
  codigo?: unknown;
  unidade?: unknown;
  modo?: unknown;
  itens?: unknown;
  /** Só vem quando o cliente marcou a caixa de lembrete (desmarcada por padrão): { consentimento: true, nome, telefone }. */
  lembrete?: unknown;
  /** Só vem quando o cliente marcou a caixa de avaliação no Google (desmarcada por padrão): { consentimento: true, nome, telefone }. */
  avaliacao?: unknown;
  /** Só em retirada e só se o cliente preencheu (opcional): WhatsApp para o aviso de "pedido pronto". */
  avisoTelefone?: unknown;
  /** A cesta tem item com receita: o aviso de pronto lembra de trazer a receita. */
  comReceita?: unknown;
  /** O que o cliente digitou na cesta: { nome, rua, bairro, telefone, pagamento, trocoCentavos }. Tudo opcional; ver cliente-pedido.ts. */
  cliente?: unknown;
};
type Banco = {
  exec(sql: string): Promise<unknown>;
  prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<unknown> } };
};

async function prepararTabela(db: Banco) {
  await db.exec("CREATE TABLE IF NOT EXISTS pre_venda (id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, codigo TEXT NOT NULL, unidade TEXT NOT NULL, modo TEXT NOT NULL, itens_json TEXT NOT NULL, total_centavos INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'nova', criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL)");
  await db.exec("CREATE INDEX IF NOT EXISTS pre_venda_criado_em ON pre_venda (criado_em DESC)");
}

/**
 * Grava um resumo da cesta quando o cliente abre o WhatsApp, com o nome, o endereço (só em entrega), o celular (opcional) e a
 * forma de pagamento que ele digitou na cesta, para a equipe separar e entregar (cliente-pedido.ts). Esses dados são apagados
 * quando o pedido é concluído ou cancelado e em 90 dias. Se o cliente marcou a caixa de lembrete de recompra, nome e celular
 * vão também para recompra_contato, com o texto e a hora do consentimento (LGPD), e somem em 90 dias ou quando ele pede para sair.
 */
export async function POST(request: Request) {
  const tamanho = Number(request.headers.get("content-length") || 0);
  if (corpoPreVendaGrandeDemais(tamanho)) return Response.json({ ok: false, erro: "pedido_grande" }, { status: 413, headers: SEM_CACHE });

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host) {
    try {
      if (new URL(origin).host.toLowerCase() !== host.toLowerCase()) return Response.json({ ok: false, erro: "origem_invalida" }, { status: 403, headers: SEM_CACHE });
    } catch {
      return Response.json({ ok: false, erro: "origem_invalida" }, { status: 403, headers: SEM_CACHE });
    }
  }

  // 30 envios / 10 min por visitante (IP). Um cliente normal não chega perto disso; a cesta e o WhatsApp seguem mesmo se vier 429.
  if (!(await permitirPreVenda(request, banco() as BancoLimite | null))) return respostaLimitePreVenda();

  const bruto = await request.text().catch(() => "");
  if (corpoPreVendaGrandeDemais(bruto.length)) return Response.json({ ok: false, erro: "pedido_grande" }, { status: 413, headers: SEM_CACHE });
  let entrada: Entrada | null = null;
  try {
    entrada = bruto ? (JSON.parse(bruto) as Entrada) : null;
  } catch {
    entrada = null;
  }
  if (!entrada || typeof entrada !== "object") return Response.json({ ok: false, erro: "pedido_invalido" }, { status: 400, headers: SEM_CACHE });
  const requestId = typeof entrada.requestId === "string" ? entrada.requestId.trim() : "";
  const codigo = typeof entrada.codigo === "string" ? entrada.codigo.trim().toUpperCase() : "";
  const unidade = typeof entrada.unidade === "string" ? entrada.unidade : "";
  const modo = typeof entrada.modo === "string" ? entrada.modo : "";
  if (!/^[0-9a-f-]{36}$/i.test(requestId) || !/^[A-Z0-9]{4}$/.test(codigo) || !UNIDADES.has(unidade) || !MODOS.has(modo) || !Array.isArray(entrada.itens) || entrada.itens.length < 1 || entrada.itens.length > 40) {
    return Response.json({ ok: false, erro: "pedido_invalido" }, { status: 400, headers: SEM_CACHE });
  }

  const itens: Array<{ nome: string; quantidade: number; precoCentavos: number; ean?: string }> = [];
  for (const valor of entrada.itens as ItemEntrada[]) {
    const nome = typeof valor?.nome === "string" ? valor.nome.replace(/\s+/g, " ").trim().slice(0, 180) : "";
    const quantidade = valor?.quantidade;
    const precoCentavos = valor?.precoCentavos;
    if (!nome || !Number.isInteger(quantidade) || Number(quantidade) < 1 || Number(quantidade) > 20 || !Number.isInteger(precoCentavos) || Number(precoCentavos) < 1 || Number(precoCentavos) > 10_000_000) {
      return Response.json({ ok: false, erro: "item_invalido" }, { status: 400, headers: SEM_CACHE });
    }
    // O código de barras vem do catálogo pelo slug; o navegador não define esse valor.
    const ean = eanDoSlug(valor?.slug);
    itens.push({ nome, quantidade: Number(quantidade), precoCentavos: Number(precoCentavos), ...(ean ? { ean } : {}) });
  }
  const total = itens.reduce((soma, item) => soma + item.precoCentavos * item.quantidade, 0);
  if (!Number.isSafeInteger(total) || total > 500_000_000) return Response.json({ ok: false, erro: "total_invalido" }, { status: 400, headers: SEM_CACHE });

  const db = banco() as Banco | null;
  if (!db) return Response.json({ ok: false, erro: "sem_banco" }, { status: 503, headers: SEM_CACHE });
  const agora = new Date().toISOString();
  const id = crypto.randomUUID();
  const avisoTelefone = telefoneDoAviso(modo, entrada.avisoTelefone);
  const comReceita = entrada.comReceita === true ? 1 : 0;
  const cliente = validarCliente(modo, entrada.cliente);
  const bairroDoCliente = entrada.cliente && typeof entrada.cliente === "object" ? (entrada.cliente as Record<string, unknown>).bairro : undefined;
  const taxaEntrega = modo === "casa" ? taxaEntregaDoBairro(bairroDoCliente) : 0;
  try {
    await prepararTabela(db);
    await garantirColunasRetirada(db as unknown as BancoCompleto);
    // Retém no máximo 90 dias de itens de cesta, que podem revelar informações sensíveis de saúde.
    const limite = new Date(Date.now() - 90 * 86_400_000).toISOString();
    await db.prepare("DELETE FROM pre_venda WHERE criado_em < ?").bind(limite).run();
    await db.prepare("INSERT OR IGNORE INTO pre_venda (id, request_id, codigo, unidade, modo, itens_json, total_centavos, status, criado_em, atualizado_em, aviso_telefone, com_receita, cliente_nome, cliente_endereco, cliente_telefone, forma_pagamento, taxa_entrega_centavos) VALUES (?, ?, ?, ?, ?, ?, ?, 'nova', ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, requestId, codigo, unidade, modo, JSON.stringify(itens), total, agora, agora, avisoTelefone, comReceita, cliente.nome, cliente.endereco, cliente.telefone, cliente.pagamento, taxaEntrega).run();
    const lembrete = validarLembrete(entrada.lembrete);
    const avaliacao = validarConsentimentoAvaliacao(entrada.avaliacao);
    if (lembrete || avaliacao) {
      // O beacon pode chegar duas vezes: o consentimento fica com a cesta que foi gravada primeiro.
      const gravada = await (db as unknown as BancoCompleto).prepare("SELECT id FROM pre_venda WHERE request_id = ?").bind(requestId).first<{ id: string }>();
      if (gravada?.id) {
        if (lembrete) await gravarConsentimento(db as unknown as BancoCompleto, gravada.id, lembrete, new Date(agora));
        if (avaliacao) await gravarConsentimentoAvaliacao(db as unknown as BancoCompleto, gravada.id, avaliacao, new Date(agora));
      }
    }
    // Pedido fechado: a cesta esquecida desta visita (ou do mesmo celular) sai da lista da equipe.
    await marcarCestaConvertida(db as unknown as BancoCompleto, { requestId, telefone: lembrete?.telefone ?? avaliacao?.telefone ?? avisoTelefone }, new Date(agora));
  } catch {
    return Response.json({ ok: false, erro: "falha_ao_gravar" }, { status: 503, headers: SEM_CACHE });
  }
  return Response.json({ ok: true }, { status: 201, headers: SEM_CACHE });
}
