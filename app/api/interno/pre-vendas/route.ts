import { banco, lerExportBruto } from "../../../estoque-fonte";
import { idPedidoVinculado } from "../../../pedido-vinculado";
import type { Banco as BancoCompleto } from "../../../nomes-corrigidos";
import { garantirColunasRetirada, telefoneDoAviso } from "../../../retirada";
import { detectarAlertasFarmacia, linkRetiradaPronta, linkSaiuEntrega, normalizarChaveProduto } from "../../../expedicao";
import { validarCliente } from "../../../cliente-pedido";
import { eanDoSlug, taxaEntregaDoBairro } from "../../../pedido-extras";
import { nomeDeExibicao } from "../../../nome-exibicao";
import { acharPorSlug, carregarCatalogoNacoes, slugify } from "../../../nacoes-unidas/produtos/catalogo";
import { eanDaFoto, FOTOS_NACOES, fotoDoProduto } from "../../../nacoes-unidas/produtos/imagens";
import { carregarRestritos } from "../../../nacoes-unidas/produtos/receita";
import {
  aplicarEdicao,
  avisoEntrega,
  ENTREGA_DESCARTADA,
  garantirColunasEdicao,
  HISTORICO_MAX,
  lerEntregasLigadas,
  lerHistorico,
  lerItens,
  linkPedidoAtualizado,
  mensagemPedidoAtualizado,
  motivoBloqueio,
  validarAutor,
  type ItemCatalogoPedido,
} from "../../../pedido-edicao";

export const dynamic = "force-dynamic";
const SEM_CACHE = { "cache-control": "no-store" };

type ItemPreVenda = { nome: string; quantidade: number; precoCentavos: number; ean?: string; foto?: string; categoria?: string };
type LinhaPreVenda = {
  id: string;
  codigo: string;
  unidade: string;
  modo: "retirar" | "casa";
  itens_json: string;
  total_centavos: number;
  taxa_entrega_centavos?: number | null;
  status: "nova" | "atendimento" | "concluida" | "cancelada";
  criado_em: string;
  atualizado_em: string;
  aviso_telefone: string | null;
  cliente_nome: string | null;
  cliente_endereco: string | null;
  cliente_telefone: string | null;
  forma_pagamento: string | null;
  editado_em: string | null;
  editado_por: string | null;
  edicoes_json: string | null;
};
type LinhaLogistica = { pre_venda_id: string; etapa: string; itens_json: string; responsavel: string | null; atualizado_em: string; historico_json: string };
type Statement = {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
type Banco = {
  exec(sql: string): Promise<unknown>;
  prepare(sql: string): Statement;
};

let chavesReceitaCache: Set<string> | null = null;
let eansComFotoCache: Set<string> | null = null;
let categoriasPorNomeCache: Map<string, string> | null = null;
let eansDmasterCache: { em: number; mapa: Map<string, string> } | null = null;
const TTL_EANS_DMASTER_MS = 5 * 60_000;

async function eansDmasterMemo(): Promise<Map<string, string>> {
  if (eansDmasterCache && Date.now() - eansDmasterCache.em < TTL_EANS_DMASTER_MS) {
    return eansDmasterCache.mapa;
  }
  const mapa = new Map<string, string>();
  const bruto = await lerExportBruto().catch(() => null);
  if (bruto?.itens?.length) {
    for (const it of bruto.itens) {
      const cod = String(it.CodigoDeBarras ?? "").replace(/\D/g, "");
      const prod = typeof it.Produto === "string" ? it.Produto.trim() : "";
      if (!prod || !/^\d{8,14}$/.test(cod)) continue;
      mapa.set(normalizarChaveProduto(prod), cod);
      mapa.set(normalizarChaveProduto(nomeDeExibicao(prod)), cod);
    }
    eansDmasterCache = { em: Date.now(), mapa };
  }
  return mapa;
}
function eansComFotoMemo(): Set<string> {
  if (!eansComFotoCache) eansComFotoCache = new Set(Object.values(FOTOS_NACOES));
  return eansComFotoCache;
}
function categoriasPorNomeMemo(): Map<string, string> {
  if (categoriasPorNomeCache) return categoriasPorNomeCache;
  const mapa = new Map<string, string>();
  for (const item of carregarCatalogoNacoes().itens) {
    mapa.set(normalizarChaveProduto(item.nome), item.categoria);
    mapa.set(normalizarChaveProduto(nomeDeExibicao(item.nome)), item.categoria);
  }
  const restritos = carregarRestritos();
  for (const item of [...restritos.receita, ...restritos.controlados]) {
    mapa.set(normalizarChaveProduto(item.nome), "Medicamentos");
    mapa.set(normalizarChaveProduto(nomeDeExibicao(item.nome)), "Medicamentos");
  }
  categoriasPorNomeCache = mapa;
  return mapa;
}
function fotoDoItemPedido(item: { nome: string; ean?: string }): string | undefined {
  const porNome = fotoDoProduto(item.nome);
  if (porNome) return porNome;
  const ean = typeof item.ean === "string" ? item.ean.trim() : "";
  return ean && eansComFotoMemo().has(ean) ? `/produtos/${ean}.webp` : undefined;
}
function chavesReceitaMemo(): Set<string> {
  if (chavesReceitaCache) return chavesReceitaCache;
  const restritos = carregarRestritos();
  const chaves = new Set<string>();
  for (const item of [...restritos.receita, ...restritos.controlados]) {
    chaves.add(normalizarChaveProduto(item.nome));
    chaves.add(normalizarChaveProduto(nomeDeExibicao(item.nome)));
  }
  chavesReceitaCache = chaves;
  return chaves;
}

async function prepararTabela(db: Banco) {
  await db.exec("CREATE TABLE IF NOT EXISTS pre_venda (id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, codigo TEXT NOT NULL, unidade TEXT NOT NULL, modo TEXT NOT NULL, itens_json TEXT NOT NULL, total_centavos INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'nova', criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL)");
  await db.exec("CREATE INDEX IF NOT EXISTS pre_venda_criado_em ON pre_venda (criado_em DESC)");
}

/** Lista interna protegida pelo middleware de autenticação da equipe. */
export async function GET(request: Request) {
  const ids = new URL(request.url).searchParams.getAll("pedido");
  const pedidoId = ids.length === 1 ? idPedidoVinculado(ids[0]) : null;
  if (ids.length && !pedidoId) return Response.json({ ok: false, erro: "pedido_invalido" }, { status: 400, headers: SEM_CACHE });
  const db = banco() as Banco | null;
  if (!db) return Response.json({ ok: false, erro: "sem_banco" }, { status: 503, headers: SEM_CACHE });
  await prepararTabela(db);
  await garantirColunasRetirada(db as unknown as BancoCompleto);
  await garantirColunasEdicao(db as unknown as BancoCompleto);
  const limite = new Date(Date.now() - 90 * 86_400_000).toISOString();
  if (!pedidoId) await db.prepare("DELETE FROM pre_venda WHERE criado_em < ?").bind(limite).run();
  await db.exec("CREATE TABLE IF NOT EXISTS pedido_logistica (pre_venda_id TEXT PRIMARY KEY, etapa TEXT NOT NULL DEFAULT 'pendente', itens_json TEXT NOT NULL DEFAULT '[]', responsavel TEXT, atualizado_em TEXT NOT NULL, historico_json TEXT NOT NULL DEFAULT '[]')");
  if (!pedidoId) await db.prepare("DELETE FROM pedido_logistica WHERE pre_venda_id NOT IN (SELECT id FROM pre_venda)").bind().run();
  const selecionar = "SELECT id, codigo, unidade, modo, itens_json, total_centavos, status, criado_em, atualizado_em, aviso_telefone, cliente_nome, cliente_endereco, cliente_telefone, forma_pagamento, editado_em, editado_por, edicoes_json, taxa_entrega_centavos FROM pre_venda WHERE criado_em >= ?";
  const { results } = await (pedidoId
    ? db.prepare(`${selecionar} AND id = ?`).bind(limite, pedidoId)
    : db.prepare(`${selecionar} ORDER BY criado_em DESC LIMIT 500`).bind(limite)
  ).all<LinhaPreVenda>();
  const logisticaPorId = new Map<string, LinhaLogistica>();
  if (results.length) {
    const ids = results.map((linha) => linha.id);
    const marcas = ids.map(() => "?").join(", ");
    const logistica = await db.prepare(`SELECT pre_venda_id, etapa, itens_json, responsavel, atualizado_em, historico_json FROM pedido_logistica WHERE pre_venda_id IN (${marcas})`).bind(...ids).all<LinhaLogistica>();
    for (const linha of logistica.results) logisticaPorId.set(linha.pre_venda_id, linha);
  }
  const abertas = results.filter((l) => l.status === "nova" || l.status === "atendimento").map((l) => l.id);
  const [entregas, eansDmaster] = await Promise.all([
    lerEntregasLigadas(db as unknown as BancoCompleto, abertas),
    eansDmasterMemo(),
  ]);
  const itens = results.flatMap((linha) => {
    let produtos: ItemPreVenda[];
    try {
      const parsed: unknown = JSON.parse(linha.itens_json);
      if (!Array.isArray(parsed) || parsed.length > 40) return [];
      produtos = parsed
        .filter((item): item is ItemPreVenda => Boolean(
          item && typeof item.nome === "string" && Number.isInteger(item.quantidade) && Number.isInteger(item.precoCentavos),
        ))
        .map((item) => {
          const eanAtual = typeof item.ean === "string" && /^\d{8,14}$/.test(item.ean.trim()) ? item.ean.trim() : undefined;
          const chaveNome = normalizarChaveProduto(item.nome);
          const ean = eanAtual ?? eansDmaster.get(chaveNome) ?? eanDaFoto(item.nome) ?? undefined;
          const foto = fotoDoItemPedido({ nome: item.nome, ean });
          const categoria = categoriasPorNomeMemo().get(chaveNome);
          return {
            ...item,
            ...(ean ? { ean } : {}),
            ...(foto ? { foto } : {}),
            ...(categoria ? { categoria } : {}),
          };
        });
    } catch {
      return [];
    }
    const status = ["nova", "atendimento", "concluida", "cancelada"].includes(linha.status) ? linha.status : "nova";
    const totalCentavos = Number(linha.total_centavos) || 0;
    const ligadas = entregas.get(linha.id) ?? [];
    const logistica = logisticaPorId.get(linha.id);
    let estadosLogistica: Array<{ estado: string; nota: string }> = [];
    let historicoLogistica: Array<{ etapa: string; em: string; por: string }> = [];
    try {
      const parsed: unknown = JSON.parse(logistica?.itens_json ?? "[]");
      if (Array.isArray(parsed)) estadosLogistica = parsed.slice(0, produtos.length).map((item) => ({
        estado: ["pendente", "separado", "indisponivel", "substituido"].includes(item?.estado) ? item.estado : "pendente",
        nota: typeof item?.nota === "string" ? item.nota.slice(0, 160) : "",
      }));
    } catch { /* começa com os itens pendentes */ }
    estadosLogistica = Array.from({ length: produtos.length }, (_, i) => estadosLogistica[i] ?? { estado: "pendente", nota: "" });
    try {
      const parsed: unknown = JSON.parse(logistica?.historico_json ?? "[]");
      if (Array.isArray(parsed)) historicoLogistica = parsed.filter((item) => item && typeof item.etapa === "string" && typeof item.em === "string" && typeof item.por === "string").slice(-30);
    } catch { /* histórico inválido é ignorado */ }
    const separacaoComecou = Boolean(logistica && (logistica.etapa !== "pendente" || estadosLogistica.some((item) => item.estado !== "pendente" || item.nota)));
    const bloqueio = motivoBloqueio(status, ligadas) ?? (separacaoComecou ? "A separação já começou. Termine a conferência antes de alterar os itens do pedido." : null);
    const editadoEm = typeof linha.editado_em === "string" && linha.editado_em ? linha.editado_em : null;
    const aberta = status === "nova" || status === "atendimento";
    const linkResumo = editadoEm && aberta
      ? linkPedidoAtualizado(linha.aviso_telefone ?? null, mensagemPedidoAtualizado({ codigo: linha.codigo, unidade: linha.unidade, modo: linha.modo, itens: produtos, totalCentavos }))
      : null;
    const linkRetirada = aberta && linha.modo === "retirar"
      ? linkRetiradaPronta(linha.aviso_telefone ?? null, { codigo: linha.codigo, unidade: linha.unidade })
      : null;
    const shareLink = aberta && linha.modo === "casa"
      ? ligadas.find((e) => !ENTREGA_DESCARTADA.has(e.status) && e.shareLink)?.shareLink ?? null
      : null;
    const linkSaida = aberta && linha.modo === "casa"
      ? linkSaiuEntrega(linha.aviso_telefone ?? null, { codigo: linha.codigo, unidade: linha.unidade, shareLink })
      : null;
    const alertasFarmacia = detectarAlertasFarmacia(produtos, chavesReceitaMemo());
    return [{
      id: linha.id,
      codigo: linha.codigo,
      unidade: linha.unidade,
      modo: linha.modo,
      itens: produtos,
      totalCentavos,
      taxaEntregaCentavos: Number(linha.taxa_entrega_centavos) || 0,
      status,
      criadoEm: linha.criado_em,
      atualizadoEm: linha.atualizado_em,
      editadoEm,
      editadoPor: editadoEm ? linha.editado_por || null : null,
      historico: lerHistorico(linha.edicoes_json),
      edicao: { bloqueio, aviso: bloqueio ? null : avisoEntrega(ligadas) },
      linkResumo,
      linkRetiradaPronta: linkRetirada,
      linkSaiuEntrega: linkSaida,
      alertasFarmacia,
      temWhatsapp: Boolean(linha.aviso_telefone),
      cliente: {
        nome: linha.cliente_nome || null,
        endereco: linha.cliente_endereco || null,
        telefone: linha.cliente_telefone || linha.aviso_telefone || null,
        pagamento: linha.forma_pagamento || null,
      },
      logistica: {
        etapa: ["pendente", "separando", "aguardando_cliente", "pronto", "em_entrega", "aguardando_retirada", "entregue", "retirado"].includes(logistica?.etapa ?? "") ? logistica!.etapa : "pendente",
        itens: estadosLogistica,
        responsavel: logistica?.responsavel ?? "",
        atualizadoEm: logistica?.atualizado_em ?? null,
        historico: historicoLogistica,
      },
    }];
  });
  return Response.json({ ok: true, preVendas: itens }, { headers: SEM_CACHE });
}

const ERROS_EDICAO: Record<string, string> = {
  item_invalido: "Algum item ficou inválido. Confira as quantidades (de 1 a 20) e tente de novo.",
  sem_itens: "O pedido não pode ficar sem itens. Se o cliente desistiu de tudo, mude o andamento para \"Não fechou\".",
  muitos_itens: "O pedido pode ter no máximo 40 produtos diferentes.",
  nao_encontrado_catalogo: "Um produto incluído não está mais no catálogo do site. Busque de novo.",
  total_invalido: "O total ficou inválido. Confira as quantidades.",
  sem_mudanca: "Nada mudou no pedido.",
  autor: "Diga quem está alterando (seu nome, 2 a 40 letras).",
  bloqueado: "Este pedido não pode mais ser alterado.",
  separacao_iniciada: "A separação já começou. Termine a conferência antes de alterar os itens do pedido.",
  mudou: "O pedido mudou enquanto você editava (andamento ou itens). Toque em Atualizar e faça a alteração de novo.",
  nao_encontrada: "Pedido não encontrado.",
};

/** Catálogo do site (mesmo da busca do cabeçalho): nome de exibição e preço do dia, sem esgotados. */
function itemDoCatalogo(slug: string): ItemCatalogoPedido | null {
  const achado = acharPorSlug(carregarCatalogoNacoes().itens, slug);
  if (!achado) return null;
  return { slug: slugify(achado.nome), nome: nomeDeExibicao(achado.nome), precoCentavos: Math.round(achado.preco * 100) };
}

/**
 * A equipe altera os itens do pedido (tirar produto, mudar quantidade, incluir do catálogo).
 * Corpo: { id, atualizadoEm, por, itens: [{ indice, quantidade } | { slug, quantidade }] }. Preço nunca vem do navegador.
 */
export async function PUT(request: Request) {
  const corpo = (await request.json().catch(() => null)) as { id?: unknown; atualizadoEm?: unknown; por?: unknown; itens?: unknown } | null;
  const id = typeof corpo?.id === "string" ? corpo.id.trim() : "";
  const versao = typeof corpo?.atualizadoEm === "string" ? corpo.atualizadoEm : "";
  const falhar = (erro: string, status: number, extra: Record<string, unknown> = {}) => Response.json({ ok: false, erro, mensagem: ERROS_EDICAO[erro] ?? "Não foi possível salvar.", ...extra }, { status, headers: SEM_CACHE });
  if (!/^[0-9a-f-]{36}$/i.test(id) || !versao) return falhar("item_invalido", 400);
  const por = validarAutor(corpo?.por);
  if (!por) return falhar("autor", 400);
  const db = banco() as Banco | null;
  if (!db) return Response.json({ ok: false, erro: "sem_banco" }, { status: 503, headers: SEM_CACHE });
  await prepararTabela(db);
  const completo = db as unknown as BancoCompleto;
  await garantirColunasRetirada(completo);
  await garantirColunasEdicao(completo);
  await db.exec("CREATE TABLE IF NOT EXISTS pedido_logistica (pre_venda_id TEXT PRIMARY KEY, etapa TEXT NOT NULL DEFAULT 'pendente', itens_json TEXT NOT NULL DEFAULT '[]', responsavel TEXT, atualizado_em TEXT NOT NULL, historico_json TEXT NOT NULL DEFAULT '[]')");
  const logisticaEmCurso = await db.prepare("SELECT etapa, itens_json FROM pedido_logistica WHERE pre_venda_id = ?").bind(id)
    .first<{ etapa: string; itens_json: string }>();
  if (logisticaEmCurso) {
    let itensConferidos = false;
    try {
      const estados: unknown = JSON.parse(logisticaEmCurso.itens_json);
      itensConferidos = Array.isArray(estados) && estados.some((item) => item?.estado !== "pendente" || Boolean(item?.nota));
    } catch {
      itensConferidos = true;
    }
    if (logisticaEmCurso.etapa !== "pendente" || itensConferidos) return falhar("separacao_iniciada", 409);
  }
  const linha = await completo.prepare("SELECT id, status, itens_json, total_centavos, atualizado_em, edicoes_json FROM pre_venda WHERE id = ?").bind(id)
    .first<{ id: string; status: string; itens_json: string; total_centavos: number; atualizado_em: string; edicoes_json: string | null }>();
  if (!linha) return falhar("nao_encontrada", 404);
  if (linha.atualizado_em !== versao) return falhar("mudou", 409);
  const bloqueio = motivoBloqueio(linha.status, (await lerEntregasLigadas(completo, [id])).get(id) ?? []);
  if (bloqueio) return falhar("bloqueado", 409, { mensagem: bloqueio });

  const atuais = lerItens(linha.itens_json);
  const resultado = aplicarEdicao(atuais, corpo?.itens, itemDoCatalogo);
  if (!resultado.ok) return falhar(resultado.erro, 400);

  const agora = new Date().toISOString();
  const historico = [...lerHistorico(linha.edicoes_json), { em: agora, por, antesCentavos: Number(linha.total_centavos) || 0, depoisCentavos: resultado.totalCentavos, mudancas: resultado.mudancas.slice(0, 40) }].slice(-HISTORICO_MAX);
  // Só grava se ninguém mexeu no pedido desde a leitura e se ele continua em aberto.
  const gravado = await db.prepare("UPDATE pre_venda SET itens_json = ?, total_centavos = ?, atualizado_em = ?, editado_em = ?, editado_por = ?, edicoes_json = ? WHERE id = ? AND atualizado_em = ? AND status IN ('nova', 'atendimento')")
    .bind(JSON.stringify(resultado.itens), resultado.totalCentavos, agora, agora, por, JSON.stringify(historico), id, versao).run();
  if (!gravado.meta?.changes) return falhar("mudou", 409);
  return Response.json({ ok: true, totalCentavos: resultado.totalCentavos, itens: resultado.itens, mudancas: resultado.mudancas, editadoEm: agora }, { headers: SEM_CACHE });
}

/** Atualiza o andamento ou edita os dados/itens de um pedido aberto. */
export async function PATCH(request: Request) {
  const corpo = (await request.json().catch(() => null)) as {
    id?: unknown;
    status?: unknown;
    acao?: unknown;
    unidade?: unknown;
    modo?: unknown;
    itens?: unknown;
    comReceita?: unknown;
    taxaEntregaCentavos?: unknown;
    cliente?: unknown;
  } | null;
  const id = typeof corpo?.id === "string" ? corpo.id.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return Response.json({ ok: false, erro: "pedido_invalido", mensagem: "Pedido inválido." }, { status: 400, headers: SEM_CACHE });
  }

  const db = banco() as Banco | null;
  if (!db) return Response.json({ ok: false, erro: "sem_banco", mensagem: "Banco indisponível." }, { status: 503, headers: SEM_CACHE });
  await prepararTabela(db);
  await garantirColunasRetirada(db as unknown as BancoCompleto);

  if (corpo?.acao === "editar") {
    const unidade = typeof corpo.unidade === "string" && UNIDADES_INTERNAS.has(corpo.unidade) ? corpo.unidade : "nacoes";
    const modo = typeof corpo.modo === "string" && MODOS_INTERNOS.has(corpo.modo) ? (corpo.modo as "retirar" | "casa") : "casa";
    if (!Array.isArray(corpo.itens) || corpo.itens.length < 1 || corpo.itens.length > 40) {
      return Response.json({ ok: false, erro: "sem_itens", mensagem: "Adicione pelo menos 1 produto ao pedido." }, { status: 400, headers: SEM_CACHE });
    }
    const itens: Array<{ nome: string; quantidade: number; precoCentavos: number; ean?: string }> = [];
    for (const bruto of corpo.itens as Array<{ nome?: unknown; quantidade?: unknown; precoCentavos?: unknown; slug?: unknown; ean?: unknown }>) {
      const slug = typeof bruto?.slug === "string" ? bruto.slug.trim() : "";
      const doCatalogo = slug ? itemDoCatalogo(slug) : null;
      const nome = doCatalogo?.nome ?? (typeof bruto?.nome === "string" ? bruto.nome.replace(/\s+/g, " ").trim().slice(0, 180) : "");
      const quantidade = Number(bruto?.quantidade);
      const precoCentavos = doCatalogo?.precoCentavos ?? Number(bruto?.precoCentavos);
      if (!nome || !Number.isInteger(quantidade) || quantidade < 1 || quantidade > 20 || !Number.isInteger(precoCentavos) || precoCentavos < 1 || precoCentavos > 10_000_000) {
        return Response.json({ ok: false, erro: "item_invalido", mensagem: "Confira o nome, a quantidade (1 a 20) e o preço de cada produto." }, { status: 400, headers: SEM_CACHE });
      }
      const eanLimpo = typeof bruto?.ean === "string" ? bruto.ean.replace(/\D/g, "") : "";
      const ean = (slug ? eanDoSlug(slug) : null) ?? (eanLimpo.length >= 6 && eanLimpo.length <= 14 ? eanLimpo : null);
      itens.push({ nome, quantidade, precoCentavos, ...(ean ? { ean } : {}) });
    }
    const total = itens.reduce((soma, item) => soma + item.precoCentavos * item.quantidade, 0);
    if (!Number.isSafeInteger(total) || total > 500_000_000) {
      return Response.json({ ok: false, erro: "total_invalido", mensagem: "Total do pedido inválido." }, { status: 400, headers: SEM_CACHE });
    }
    const cliente = validarCliente(modo, corpo.cliente);
    const bairroDoCliente = corpo.cliente && typeof corpo.cliente === "object" ? (corpo.cliente as Record<string, unknown>).bairro : undefined;
    const taxaExplicita = Number.isInteger(corpo.taxaEntregaCentavos) && Number(corpo.taxaEntregaCentavos) >= 0 && Number(corpo.taxaEntregaCentavos) <= 50_000
      ? Number(corpo.taxaEntregaCentavos)
      : null;
    const taxaEntrega = modo === "casa" ? (taxaExplicita !== null ? taxaExplicita : taxaEntregaDoBairro(bairroDoCliente)) : 0;
    const avisoTelefone = modo === "retirar" ? telefoneDoAviso(modo, cliente.telefone) : null;
    const comReceita = corpo.comReceita === true ? 1 : 0;
    const agora = new Date().toISOString();

    const resultado = await db.prepare(
      "UPDATE pre_venda SET unidade = ?, modo = ?, itens_json = ?, total_centavos = ?, atualizado_em = ?, aviso_telefone = ?, com_receita = ?, cliente_nome = ?, cliente_endereco = ?, cliente_telefone = ?, forma_pagamento = ?, taxa_entrega_centavos = ? WHERE id = ? AND status IN ('nova', 'atendimento')",
    )
      .bind(unidade, modo, JSON.stringify(itens), total, agora, avisoTelefone, comReceita, cliente.nome, cliente.endereco, cliente.telefone, cliente.pagamento, taxaEntrega, id)
      .run();
    if (!resultado.meta?.changes) {
      return Response.json({ ok: false, erro: "nao_encontrada", mensagem: "Pedido não encontrado ou já encerrado." }, { status: 404, headers: SEM_CACHE });
    }
    // Alinha o tamanho do array de logística ao novo array de itens para evitar divergência na conferência.
    try {
      await db.exec("CREATE TABLE IF NOT EXISTS pedido_logistica (pre_venda_id TEXT PRIMARY KEY, etapa TEXT NOT NULL DEFAULT 'pendente', itens_json TEXT NOT NULL DEFAULT '[]', responsavel TEXT, atualizado_em TEXT NOT NULL, historico_json TEXT NOT NULL DEFAULT '[]')");
      const logAtual = await db.prepare("SELECT itens_json FROM pedido_logistica WHERE pre_venda_id = ?").bind(id).first<{ itens_json: string }>();
      if (logAtual) {
        let antigos: Array<{ estado: string; nota: string }> = [];
        try { antigos = JSON.parse(logAtual.itens_json); } catch { antigos = []; }
        const alinhados = itens.map((_, i) => antigos[i] ?? { estado: "pendente", nota: "" });
        await db.prepare("UPDATE pedido_logistica SET itens_json = ?, atualizado_em = ? WHERE pre_venda_id = ?")
          .bind(JSON.stringify(alinhados), agora, id).run();
      }
    } catch { /* tabela opcional */ }

    return Response.json({ ok: true, id }, { headers: SEM_CACHE });
  }

  const status = corpo?.status;
  if (!["nova", "atendimento", "concluida", "cancelada"].includes(String(status))) {
    return Response.json({ ok: false, erro: "pedido_invalido" }, { status: 400, headers: SEM_CACHE });
  }
  // Concluída: o WhatsApp do aviso e os dados do cliente (nome, endereço, celular, pagamento) não servem mais e são apagados.
  // Cancelada: os dados ficam na aba Cancelados (apagados em até 90 dias, pela rotina de limpeza).
  const encerrada = status === "concluida";
  const resultado = await db.prepare(`UPDATE pre_venda SET status = ?, atualizado_em = ?${encerrada ? ", aviso_telefone = NULL, cliente_nome = NULL, cliente_endereco = NULL, cliente_telefone = NULL, forma_pagamento = NULL" : ""} WHERE id = ?`)
    .bind(status, new Date().toISOString(), id).run();
  if (!resultado.meta?.changes) return Response.json({ ok: false, erro: "nao_encontrada" }, { status: 404, headers: SEM_CACHE });
  return Response.json({ ok: true }, { headers: SEM_CACHE });
}

const UNIDADES_INTERNAS = new Set(["fatima", "nacoes", "itacolomi"]);
const MODOS_INTERNOS = new Set(["retirar", "casa"]);
const ALFABETO_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function gerarCodigoPedido(): string {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += ALFABETO_CODIGO[b % ALFABETO_CODIGO.length];
  return out;
}

/** Cria um novo pedido manualmente pela equipe (telefone/WhatsApp) direto na fila de separação. */
export async function POST(request: Request) {
  const corpo = (await request.json().catch(() => null)) as {
    unidade?: unknown;
    modo?: unknown;
    itens?: unknown;
    comReceita?: unknown;
    taxaEntregaCentavos?: unknown;
    cliente?: unknown;
  } | null;

  if (!corpo || typeof corpo !== "object") {
    return Response.json({ ok: false, erro: "pedido_invalido", mensagem: "Dados do pedido inválidos." }, { status: 400, headers: SEM_CACHE });
  }

  const unidade = typeof corpo.unidade === "string" && UNIDADES_INTERNAS.has(corpo.unidade) ? corpo.unidade : "nacoes";
  const modo = typeof corpo.modo === "string" && MODOS_INTERNOS.has(corpo.modo) ? (corpo.modo as "retirar" | "casa") : "casa";
  if (!Array.isArray(corpo.itens) || corpo.itens.length < 1 || corpo.itens.length > 40) {
    return Response.json({ ok: false, erro: "sem_itens", mensagem: "Adicione pelo menos 1 produto ao pedido." }, { status: 400, headers: SEM_CACHE });
  }

  const itens: Array<{ nome: string; quantidade: number; precoCentavos: number; ean?: string }> = [];
  for (const bruto of corpo.itens as Array<{ nome?: unknown; quantidade?: unknown; precoCentavos?: unknown; slug?: unknown; ean?: unknown }>) {
    const slug = typeof bruto?.slug === "string" ? bruto.slug.trim() : "";
    const doCatalogo = slug ? itemDoCatalogo(slug) : null;
    const nome = doCatalogo?.nome ?? (typeof bruto?.nome === "string" ? bruto.nome.replace(/\s+/g, " ").trim().slice(0, 180) : "");
    const quantidade = Number(bruto?.quantidade);
    const precoCentavos = doCatalogo?.precoCentavos ?? Number(bruto?.precoCentavos);
    if (!nome || !Number.isInteger(quantidade) || quantidade < 1 || quantidade > 20 || !Number.isInteger(precoCentavos) || precoCentavos < 1 || precoCentavos > 10_000_000) {
      return Response.json({ ok: false, erro: "item_invalido", mensagem: "Confira o nome, a quantidade (1 a 20) e o preço de cada produto." }, { status: 400, headers: SEM_CACHE });
    }
    const eanLimpo = typeof bruto?.ean === "string" ? bruto.ean.replace(/\D/g, "") : "";
    const ean = (slug ? eanDoSlug(slug) : null) ?? (eanLimpo.length >= 6 && eanLimpo.length <= 14 ? eanLimpo : null);
    itens.push({ nome, quantidade, precoCentavos, ...(ean ? { ean } : {}) });
  }

  const total = itens.reduce((soma, item) => soma + item.precoCentavos * item.quantidade, 0);
  if (!Number.isSafeInteger(total) || total > 500_000_000) {
    return Response.json({ ok: false, erro: "total_invalido", mensagem: "Total do pedido inválido." }, { status: 400, headers: SEM_CACHE });
  }

  const db = banco() as Banco | null;
  if (!db) return Response.json({ ok: false, erro: "sem_banco", mensagem: "Banco indisponível." }, { status: 503, headers: SEM_CACHE });

  const cliente = validarCliente(modo, corpo.cliente);
  const bairroDoCliente = corpo.cliente && typeof corpo.cliente === "object" ? (corpo.cliente as Record<string, unknown>).bairro : undefined;
  const taxaExplicita = Number.isInteger(corpo.taxaEntregaCentavos) && Number(corpo.taxaEntregaCentavos) >= 0 && Number(corpo.taxaEntregaCentavos) <= 50_000
    ? Number(corpo.taxaEntregaCentavos)
    : null;
  const taxaEntrega = modo === "casa" ? (taxaExplicita !== null ? taxaExplicita : taxaEntregaDoBairro(bairroDoCliente)) : 0;
  const avisoTelefone = modo === "retirar" ? telefoneDoAviso(modo, cliente.telefone) : null;
  const comReceita = corpo.comReceita === true ? 1 : 0;
  const agora = new Date().toISOString();
  const id = crypto.randomUUID();
  const requestId = crypto.randomUUID();
  const codigo = gerarCodigoPedido();

  try {
    await prepararTabela(db);
    await garantirColunasRetirada(db as unknown as BancoCompleto);
    await db.prepare("INSERT INTO pre_venda (id, request_id, codigo, unidade, modo, itens_json, total_centavos, status, criado_em, atualizado_em, aviso_telefone, com_receita, cliente_nome, cliente_endereco, cliente_telefone, forma_pagamento, taxa_entrega_centavos) VALUES (?, ?, ?, ?, ?, ?, ?, 'nova', ?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, requestId, codigo, unidade, modo, JSON.stringify(itens), total, agora, agora, avisoTelefone, comReceita, cliente.nome, cliente.endereco, cliente.telefone, cliente.pagamento, taxaEntrega).run();
  } catch {
    return Response.json({ ok: false, erro: "falha_ao_gravar", mensagem: "Não foi possível criar o pedido. Tente novamente." }, { status: 503, headers: SEM_CACHE });
  }

  return Response.json({ ok: true, id, codigo }, { status: 201, headers: SEM_CACHE });
}
