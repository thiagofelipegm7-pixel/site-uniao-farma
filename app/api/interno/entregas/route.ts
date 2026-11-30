import { banco, segredo } from "../../../estoque-fonte";
import { bairrosOficiais, validarCepParaCotar, type OverrideTaxaBairro } from "../../../area-entrega";
import { geocodificar, normalizarEndereco } from "../../../geocodificar";
import {
  COLETA_LOJA,
  ErroLalamove,
  cancelarPedido,
  chamarEntregador,
  consultarEntregador,
  consultarPedido,
  cotarEntrega,
  lalamoveConfigurado,
  lalamoveModoTeste,
  mensagemErroLalamove,
  telefoneE164,
} from "../../../lalamove";
import { ErroUber, configUber, criarClienteUber, entregadorUber, mensagemErroUber, precoUber, uberModoTeste } from "../../../uber-direct";
import { ErroMotoboysBh, configMotoboysBh, criarClienteMotoboysBh, mensagemErroMotoboysBh, motoboysBhModoTeste } from "../../../motoboys-bh";

export const dynamic = "force-dynamic";
const SEM_CACHE = { "cache-control": "no-store" };
// Nome, telefone e endereço do cliente ficam no máximo 90 dias, como as pré-vendas.
const RETENCAO_MS = 90 * 86_400_000;

type Statement = {
  bind(...values: unknown[]): Statement;
  all<T>(): Promise<{ results: T[] }>;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
type Banco = { exec(sql: string): Promise<unknown>; prepare(sql: string): Statement };

type Provedor = "lalamove" | "uber" | "motoboysbh";
const NOME_PROVEDOR: Record<Provedor, string> = { lalamove: "Lalamove", uber: "Uber Direct", motoboysbh: "Motoboys BH" };
const PROVEDORES: Provedor[] = ["lalamove", "uber", "motoboysbh"];

type Linha = {
  id: string;
  provedor: Provedor | null;
  pre_venda_id: string | null;
  codigo: string | null;
  endereco: string;
  complemento: string | null;
  encontrado: string | null;
  lat: number;
  lng: number;
  quotation_id: string | null;
  stop_coleta: string | null;
  stop_entrega: string | null;
  preco_total: string | null;
  moeda: string | null;
  preco_json: string | null;
  distancia_m: number | null;
  cotacao_expira_em: string | null;
  cliente_nome: string | null;
  cliente_telefone: string | null;
  order_id: string | null;
  status: string;
  driver_id: string | null;
  driver_nome: string | null;
  driver_telefone: string | null;
  driver_placa: string | null;
  driver_veiculo: string | null;
  share_link: string | null;
  sandbox: number;
  erro: string | null;
  taxa_cliente_centavos: number | null;
  ocorrencia: string | null;
  ocorrencia_nota: string | null;
  criado_em: string;
  atualizado_em: string;
};

const OCORRENCIAS = new Set(["", "cliente_ausente", "endereco_incompleto", "recusa", "item_faltante", "outro"]);

let tabelaPronta = false;

async function prepararTabela(db: Banco) {
  if (tabelaPronta) return;
  // A tabela nasceu só para a Lalamove; o Uber usa a mesma, com a coluna provedor (linhas antigas ficam 'lalamove').
  await db.exec("CREATE TABLE IF NOT EXISTS entrega_lalamove (id TEXT PRIMARY KEY, provedor TEXT NOT NULL DEFAULT 'lalamove', pre_venda_id TEXT, codigo TEXT, endereco TEXT NOT NULL, complemento TEXT, encontrado TEXT, lat REAL NOT NULL, lng REAL NOT NULL, quotation_id TEXT, stop_coleta TEXT, stop_entrega TEXT, preco_total TEXT, moeda TEXT, preco_json TEXT, distancia_m INTEGER, cotacao_expira_em TEXT, cliente_nome TEXT, cliente_telefone TEXT, order_id TEXT, status TEXT NOT NULL DEFAULT 'cotada', driver_id TEXT, driver_nome TEXT, driver_telefone TEXT, driver_placa TEXT, driver_veiculo TEXT, share_link TEXT, sandbox INTEGER NOT NULL DEFAULT 1, erro TEXT, taxa_cliente_centavos INTEGER, ocorrencia TEXT, ocorrencia_nota TEXT, criado_em TEXT NOT NULL, atualizado_em TEXT NOT NULL)");
  await db.exec("CREATE INDEX IF NOT EXISTS entrega_lalamove_criado_em ON entrega_lalamove (criado_em DESC)");
  await db.exec("CREATE TABLE IF NOT EXISTS entrega_taxas_bairro (bairro TEXT PRIMARY KEY, ativo INTEGER NOT NULL DEFAULT 1, taxa_centavos INTEGER NOT NULL, atualizado_em TEXT NOT NULL)");
  const { results } = await db.prepare("PRAGMA table_info(entrega_lalamove)").all<{ name: string }>();
  const colunas = new Set(results.map((c) => c.name));
  for (const [coluna, tipo] of [
    ["provedor", "TEXT NOT NULL DEFAULT 'lalamove'"],
    ["driver_veiculo", "TEXT"],
    ["taxa_cliente_centavos", "INTEGER"],
    ["ocorrencia", "TEXT"],
    ["ocorrencia_nota", "TEXT"],
  ] as const) {
    if (colunas.has(coluna)) continue;
    try {
      await db.exec(`ALTER TABLE entrega_lalamove ADD COLUMN ${coluna} ${tipo}`);
    } catch (e) {
      // Outra requisição pode ter criado a coluna ao mesmo tempo.
      if (!/duplicate column/i.test(String(e))) throw e;
    }
  }
  tabelaPronta = true;
}

async function carregarOverridesTaxas(db: Banco): Promise<OverrideTaxaBairro[]> {
  try {
    const { results } = await db.prepare("SELECT bairro, ativo, taxa_centavos FROM entrega_taxas_bairro").all<{ bairro: string; ativo: number; taxa_centavos: number }>();
    return results.map((r) => ({
      bairro: r.bairro,
      ativo: Boolean(r.ativo),
      taxaCentavos: Number(r.taxa_centavos),
    }));
  } catch {
    return [];
  }
}

async function listarTaxasBairro(db: Banco): Promise<Array<OverrideTaxaBairro & { taxaPadraoCentavos: number }>> {
  const overrides = await carregarOverridesTaxas(db);
  const mapa = new Map(overrides.map((o) => [o.bairro, o]));
  return bairrosOficiais().map((oficial) => {
    const ov = mapa.get(oficial.bairro);
    return {
      bairro: oficial.bairro,
      ativo: ov ? ov.ativo : true,
      taxaCentavos: ov ? ov.taxaCentavos : oficial.taxaCentavos,
      taxaPadraoCentavos: oficial.taxaCentavos,
    };
  });
}

function provedorDa(l: Linha): Provedor {
  return l.provedor === "uber" || l.provedor === "motoboysbh" ? l.provedor : "lalamove";
}

const uber = () => {
  const cfg = configUber(segredo);
  return cfg ? criarClienteUber(cfg) : null;
};
const motoboysBh = () => {
  const cfg = configMotoboysBh(segredo);
  return cfg ? criarClienteMotoboysBh(cfg) : null;
};
const configurado = (p: Provedor) =>
  p === "uber" ? Boolean(configUber(segredo)) : p === "motoboysbh" ? Boolean(configMotoboysBh(segredo)) : lalamoveConfigurado();
const modoTeste = (p: Provedor) => (p === "uber" ? uberModoTeste(segredo) : p === "motoboysbh" ? motoboysBhModoTeste(segredo) : lalamoveModoTeste());

function publico(l: Linha) {
  let precoDetalhe: Record<string, unknown> | null = null;
  try {
    precoDetalhe = l.preco_json ? (JSON.parse(l.preco_json) as Record<string, unknown>) : null;
  } catch {
    precoDetalhe = null;
  }
  // Prazo só quando o provedor informa na cotação (o Uber manda minutos e horário previsto; a Lalamove não).
  // A Motoboys BH manda só o tempo de trajeto simulado, que vai em trajetoMin (não é prazo de entrega).
  const prazoMin = Number(precoDetalhe?.duration);
  const trajetoMin = Number(precoDetalhe?.trajetoMin);
  return {
    id: l.id,
    provedor: provedorDa(l),
    preVendaId: l.pre_venda_id,
    codigo: l.codigo,
    endereco: l.endereco,
    complemento: l.complemento,
    encontrado: l.encontrado,
    lat: l.lat,
    lng: l.lng,
    precoTotal: l.preco_total,
    moeda: l.moeda,
    precoDetalhe,
    distanciaM: l.distancia_m,
    prazoMin: Number.isFinite(prazoMin) && prazoMin > 0 ? prazoMin : null,
    trajetoMin: Number.isFinite(trajetoMin) && trajetoMin > 0 ? trajetoMin : null,
    previsaoEntrega: typeof precoDetalhe?.dropoff_eta === "string" ? precoDetalhe.dropoff_eta : null,
    cotacaoExpiraEm: l.cotacao_expira_em,
    clienteNome: l.cliente_nome,
    clienteTelefone: l.cliente_telefone,
    orderId: l.order_id,
    status: l.status,
    entregador: l.driver_id || l.driver_nome ? { id: l.driver_id ?? "", nome: l.driver_nome, telefone: l.driver_telefone, placa: l.driver_placa, veiculo: l.driver_veiculo } : null,
    shareLink: l.share_link,
    sandbox: Boolean(l.sandbox),
    erro: l.erro,
    taxaClienteCentavos: typeof l.taxa_cliente_centavos === "number" ? l.taxa_cliente_centavos : null,
    ocorrencia: l.ocorrencia ?? null,
    ocorrenciaNota: l.ocorrencia_nota ?? null,
    criadoEm: l.criado_em,
    atualizadoEm: l.atualizado_em,
  };
}

const json = (corpo: unknown, status = 200) => Response.json(corpo, { status, headers: SEM_CACHE });
const falha = (erro: string, mensagem: string, status: number) => json({ ok: false, erro, mensagem }, status);

function erroDaLalamove(e: unknown) {
  if (e instanceof ErroLalamove) {
    const status = e.status === 503 ? 503 : e.status === 402 || e.status === 409 || e.status === 429 ? e.status : e.status >= 400 && e.status < 500 ? 422 : 502;
    return falha(e.codigo, mensagemErroLalamove(e.codigo), status);
  }
  return falha("falha_lalamove", "Não foi possível falar com a Lalamove agora. Tente de novo em instantes.", 502);
}

function erroDoUber(e: unknown) {
  if (e instanceof ErroUber) {
    const status = e.status === 503 ? 503 : e.status === 402 || e.status === 409 || e.status === 429 ? e.status : e.status >= 400 && e.status < 500 ? 422 : 502;
    return falha(e.codigo, mensagemErroUber(e.codigo), status);
  }
  return falha("falha_uber", "Não foi possível falar com a Uber agora. Tente de novo em instantes.", 502);
}

function erroDaMotoboysBh(e: unknown) {
  if (e instanceof ErroMotoboysBh) {
    const status = e.status === 429 ? 429 : e.status >= 400 && e.status < 500 ? 422 : 502;
    return falha(e.codigo, mensagemErroMotoboysBh(e.codigo), status);
  }
  return falha("falha_motoboysbh", "Não foi possível falar com a Motoboys BH agora. Tente de novo em instantes.", 502);
}

const COLETA = { nome: COLETA_LOJA.nome, lat: COLETA_LOJA.lat, lng: COLETA_LOJA.lng, telefone: COLETA_LOJA.telefone };
// Situações do Uber em que ainda dá para cancelar sem o pedido ter saído da loja.
const UBER_CANCELAVEL = new Set(["pending", "pickup"]);

async function buscar(db: Banco, id: string) {
  return db.prepare("SELECT * FROM entrega_lalamove WHERE id = ?").bind(id).first<Linha>();
}

const ID_VALIDO = /^[0-9a-f-]{36}$/i;
const texto = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export async function GET(request: Request) {
  const provedores = {
    lalamove: { configurado: configurado("lalamove"), sandbox: modoTeste("lalamove") },
    uber: { configurado: configurado("uber"), sandbox: modoTeste("uber") },
    // Motoboys BH só cota pela API; a chamada do motoboy ainda é no painel dela (chamadaManual).
    motoboysbh: { configurado: configurado("motoboysbh"), sandbox: modoTeste("motoboysbh"), chamadaManual: true },
  };
  // configurado/sandbox de primeiro nível continuam sendo os da Lalamove, como antes do Uber.
  const base = { configurado: provedores.lalamove.configurado, sandbox: provedores.lalamove.sandbox, provedores, coleta: { nome: COLETA_LOJA.nome, endereco: COLETA_LOJA.endereco } };
  const db = banco() as Banco | null;
  if (!db) return json({ ok: false, erro: "sem_banco", ...base, entregas: [] }, 503);
  await prepararTabela(db);
  await db.prepare("DELETE FROM entrega_lalamove WHERE criado_em < ?").bind(new Date(Date.now() - RETENCAO_MS).toISOString()).run();
  const { results } = await db.prepare("SELECT * FROM entrega_lalamove WHERE order_id IS NOT NULL ORDER BY criado_em DESC LIMIT 100").all<Linha>();

  // Pré-venda de origem (?pv=<id>): só o código curto e o resumo, para a equipe achar a conversa no WhatsApp.
  let preVenda: { id: string; codigo: string; modo: string; totalCentavos: number } | null = null;
  const pv = new URL(request.url).searchParams.get("pv") || "";
  if (ID_VALIDO.test(pv)) {
    try {
      preVenda = await db.prepare("SELECT id, codigo, modo, total_centavos AS totalCentavos FROM pre_venda WHERE id = ?").bind(pv).first();
    } catch {
      preVenda = null;
    }
  }
  const taxasBairro = await listarTaxasBairro(db);
  return json({ ok: true, ...base, entregas: results.map(publico), preVenda, taxasBairro });
}

type Cotada = { provedor: Provedor; linha: Linha | null };
type FalhaProvedor = { provedor: Provedor; erro: string; mensagem: string; status: number };

async function cotarCom(provedor: Provedor, db: Banco, p: {
  endereco: string;
  complemento: string;
  encontrado: string;
  lat: number;
  lng: number;
  preVendaId: string | null;
  codigo: string | null;
  agora: string;
  cep: string;
  taxaClienteCentavos: number;
}): Promise<Cotada | FalhaProvedor> {
  const enderecoCompleto = p.complemento ? `${p.endereco} (${p.complemento})` : p.endereco;
  const id = crypto.randomUUID();
  if (provedor === "motoboysbh") {
    const cliente = motoboysBh();
    if (!cliente) return { provedor, erro: "nao_configurado", mensagem: mensagemErroMotoboysBh("nao_configurado"), status: 503 };
    let cotacao;
    try {
      // Só "Calcular Serviço": simulação do frete, sem criar serviço nem chamar motoboy.
      const cep = /^\d{8}$/.test(p.cep) ? `${p.cep.slice(0, 5)}-${p.cep.slice(5)}` : "";
      cotacao = await cliente.cotar({ lat: p.lat, lng: p.lng, endereco: p.endereco, complemento: p.complemento, cep });
    } catch (e) {
      const r = erroDaMotoboysBh(e);
      const j = (await r.json()) as { erro: string; mensagem: string };
      return { provedor, erro: j.erro, mensagem: j.mensagem, status: r.status };
    }
    const detalhe = { trajetoMin: cotacao.trajetoMin, modalidades: cotacao.modalidades, obs: cotacao.obs };
    await db.prepare("INSERT INTO entrega_lalamove (id, provedor, pre_venda_id, codigo, endereco, complemento, encontrado, lat, lng, preco_total, moeda, preco_json, distancia_m, status, sandbox, taxa_cliente_centavos, criado_em, atualizado_em) VALUES (?, 'motoboysbh', ?, ?, ?, ?, ?, ?, ?, ?, 'BRL', ?, ?, 'cotada', ?, ?, ?, ?)")
      .bind(id, p.preVendaId, p.codigo, p.endereco, p.complemento || null, p.encontrado, p.lat, p.lng, cotacao.total, JSON.stringify(detalhe), cotacao.distanciaM,
        modoTeste("motoboysbh") ? 1 : 0, p.taxaClienteCentavos, p.agora, p.agora).run();
    return { provedor, linha: await buscar(db, id) };
  }
  if (provedor === "uber") {
    const cliente = uber();
    if (!cliente) return { provedor, erro: "nao_configurado", mensagem: mensagemErroUber("nao_configurado"), status: 503 };
    let cotacao;
    try {
      // O Uber usa as coordenadas; o texto vai junto com cidade e UF para o entregador.
      cotacao = await cliente.cotar(COLETA, { lat: p.lat, lng: p.lng, endereco: `${p.endereco}, Sabará - MG, Brasil` });
    } catch (e) {
      const r = erroDoUber(e);
      const j = (await r.json()) as { erro: string; mensagem: string };
      return { provedor, erro: j.erro, mensagem: j.mensagem, status: r.status };
    }
    const preco = precoUber(cotacao.fee, cotacao.currency_type || cotacao.currency);
    const detalhe = { fee: cotacao.fee, currency: cotacao.currency_type || cotacao.currency, duration: cotacao.duration, pickup_duration: cotacao.pickup_duration, dropoff_eta: cotacao.dropoff_eta };
    await db.prepare("INSERT INTO entrega_lalamove (id, provedor, pre_venda_id, codigo, endereco, complemento, encontrado, lat, lng, quotation_id, preco_total, moeda, preco_json, cotacao_expira_em, status, sandbox, taxa_cliente_centavos, criado_em, atualizado_em) VALUES (?, 'uber', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'cotada', ?, ?, ?, ?)")
      .bind(id, p.preVendaId, p.codigo, p.endereco, p.complemento || null, p.encontrado, p.lat, p.lng, cotacao.id, preco.total, preco.moeda, JSON.stringify(detalhe),
        cotacao.expires ?? null, modoTeste("uber") ? 1 : 0, p.taxaClienteCentavos, p.agora, p.agora).run();
    return { provedor, linha: await buscar(db, id) };
  }
  if (!lalamoveConfigurado()) return { provedor, erro: "nao_configurado", mensagem: mensagemErroLalamove("nao_configurado"), status: 503 };
  let cotacao;
  try {
    cotacao = await cotarEntrega({ lat: p.lat, lng: p.lng, endereco: enderecoCompleto });
  } catch (e) {
    const r = erroDaLalamove(e);
    const j = (await r.json()) as { erro: string; mensagem: string };
    return { provedor, erro: j.erro, mensagem: j.mensagem, status: r.status };
  }
  const preco = cotacao.priceBreakdown ?? {};
  const distancia = Number(cotacao.distance?.value);
  await db.prepare("INSERT INTO entrega_lalamove (id, provedor, pre_venda_id, codigo, endereco, complemento, encontrado, lat, lng, quotation_id, stop_coleta, stop_entrega, preco_total, moeda, preco_json, distancia_m, cotacao_expira_em, status, sandbox, taxa_cliente_centavos, criado_em, atualizado_em) VALUES (?, 'lalamove', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'cotada', ?, ?, ?, ?)")
    .bind(id, p.preVendaId, p.codigo, p.endereco, p.complemento || null, p.encontrado, p.lat, p.lng, cotacao.quotationId, cotacao.stops[0].stopId, cotacao.stops[1].stopId,
      typeof preco.total === "string" ? preco.total : null, typeof preco.currency === "string" ? preco.currency : null, JSON.stringify(preco),
      Number.isFinite(distancia) ? Math.round(distancia) : null, cotacao.expiresAt ?? null, lalamoveModoTeste() ? 1 : 0, p.taxaClienteCentavos, p.agora, p.agora).run();
  return { provedor, linha: await buscar(db, id) };
}

export async function POST(request: Request) {
  const corpo = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const acao = corpo?.acao;
  if (!corpo || typeof acao !== "string") return falha("pedido_invalido", "Pedido inválido.", 400);

  // Sem provedor no pedido vale a Lalamove, como era antes do Uber. "ambos" (nome antigo) compara todos os ligados.
  const pedido = corpo.provedor === "uber" || corpo.provedor === "motoboysbh" || corpo.provedor === "ambos" ? corpo.provedor : "lalamove";
  if (acao === "cotar") {
    const pedidos: Provedor[] = pedido === "ambos" ? PROVEDORES.filter(configurado) : [pedido];
    if (pedido === "ambos" && pedidos.length === 0) return falha("nao_configurado", "Nenhuma integração de entrega configurada.", 503);
    if (pedido !== "ambos" && !configurado(pedido)) return falha("nao_configurado", `Integração ${NOME_PROVEDOR[pedido]} não configurada.`, 503);
  }
  const db = banco() as Banco | null;
  if (!db) return falha("sem_banco", "Banco indisponível.", 503);
  await prepararTabela(db);
  const agora = new Date().toISOString();

  if (acao === "salvar_taxa_bairro") {
    const bairro = texto(corpo.bairro, 60);
    const oficial = bairrosOficiais().find((b) => b.bairro === bairro);
    if (!oficial) return falha("bairro_invalido", "Bairro não encontrado nas faixas atendidas.", 400);
    const ativo = Boolean(corpo.ativo);
    const taxaCentavos = Number(corpo.taxaCentavos);
    if (!Number.isInteger(taxaCentavos) || taxaCentavos < 0 || taxaCentavos > 50_000) {
      return falha("taxa_invalida", "Informe uma taxa válida entre R$ 0,00 e R$ 500,00.", 400);
    }
    await db
      .prepare("INSERT INTO entrega_taxas_bairro (bairro, ativo, taxa_centavos, atualizado_em) VALUES (?, ?, ?, ?) ON CONFLICT(bairro) DO UPDATE SET ativo = excluded.ativo, taxa_centavos = excluded.taxa_centavos, atualizado_em = excluded.atualizado_em")
      .bind(bairro, ativo ? 1 : 0, taxaCentavos, agora)
      .run();
    const taxasBairro = await listarTaxasBairro(db);
    return json({ ok: true, taxasBairro });
  }

  if (acao === "cotar") {
    const endereco = normalizarEndereco(texto(corpo.endereco, 300));
    const complemento = texto(corpo.complemento, 300);
    if (endereco.length < 6) return falha("endereco_invalido", "Informe o endereço do cliente (rua, número e bairro).", 400);
    const overrides = await carregarOverridesTaxas(db);
    const area = validarCepParaCotar(texto(corpo.cep, 16), texto(corpo.bairroConfirmado, 40), overrides);
    if (!area.ok) return falha(area.erro, area.mensagem, area.statusHttp);
    let lat = Number(corpo.lat);
    let lng = Number(corpo.lng);
    let encontrado = "";
    const manual = corpo.lat !== undefined && corpo.lat !== "" && corpo.lng !== undefined && corpo.lng !== "";
    if (manual) {
      // Correção manual da equipe: só aceita pontos na região de Sabará/BH.
      if (!(lat < -19.6 && lat > -20.1 && lng < -43.5 && lng > -44.2)) return falha("coordenada_invalida", "Coordenadas fora da região de Sabará/BH.", 400);
      encontrado = "Ponto informado pela equipe";
    } else {
      const local = await geocodificar(endereco, db).catch(() => null);
      if (!local) return falha("endereco_nao_encontrado", "Não achei esse endereço no mapa. Confira rua, número e bairro, ou informe as coordenadas.", 422);
      ({ lat, lng, encontrado } = local);
    }
    const preVendaId = ID_VALIDO.test(texto(corpo.preVendaId, 36)) ? texto(corpo.preVendaId, 36) : null;
    const codigo = /^[A-Z0-9]{4}$/.test(texto(corpo.codigo, 4).toUpperCase()) ? texto(corpo.codigo, 4).toUpperCase() : null;
    const provedores: Provedor[] = pedido === "ambos" ? PROVEDORES.filter(configurado) : [pedido];
    const cep = texto(corpo.cep, 16).replace(/\D/g, "");
    const resultados = await Promise.all(provedores.map((p) => cotarCom(p, db, { endereco, complemento, encontrado, lat, lng, preVendaId, codigo, agora, cep, taxaClienteCentavos: area.taxaCentavos })));
    const cotacoes = resultados.filter((r): r is Cotada => "linha" in r && Boolean(r.linha)).map((r) => publico(r.linha as Linha));
    const falhas = resultados.filter((r): r is FalhaProvedor => "erro" in r);
    if (cotacoes.length === 0) {
      const f = falhas[0];
      const mensagem = falhas.length > 1 ? falhas.map((x) => `${NOME_PROVEDOR[x.provedor]}: ${x.mensagem}`).join(" ") : f.mensagem;
      return falha(f.erro, mensagem, f.status);
    }
    return json({ ok: true, entrega: cotacoes[0], cotacoes, falhas: falhas.map(({ provedor, erro, mensagem }) => ({ provedor, erro, mensagem })) }, 201);
  }

  const id = texto(corpo.id, 36);
  if (!ID_VALIDO.test(id)) return falha("pedido_invalido", "Entrega inválida.", 400);
  const linha = await buscar(db, id);
  if (!linha) return falha("nao_encontrada", "Entrega não encontrada.", 404);

  if (acao === "registrar_ocorrencia") {
    const ocorrencia = texto(corpo.ocorrencia, 40);
    if (!OCORRENCIAS.has(ocorrencia)) return falha("ocorrencia_invalida", "Tipo de ocorrência inválido.", 400);
    const nota = texto(corpo.nota, 160);
    await db
      .prepare("UPDATE entrega_lalamove SET ocorrencia = ?, ocorrencia_nota = ?, atualizado_em = ? WHERE id = ?")
      .bind(ocorrencia || null, ocorrencia && nota ? nota : null, agora, id)
      .run();
    const atualizada = await buscar(db, id);
    return json({ ok: true, entrega: atualizada ? publico(atualizada) : null });
  }

  const provedor = provedorDa(linha);
  if (!configurado(provedor)) return falha("nao_configurado", `Integração ${NOME_PROVEDOR[provedor]} não configurada.`, 503);

  // Motoboys BH: a API só cota por enquanto. Chamar, atualizar e cancelar são feitos no painel da Motoboys BH.
  if (provedor === "motoboysbh") return falha("chamada_manual", mensagemErroMotoboysBh("chamada_manual"), 409);

  if (acao === "chamar") {
    if (linha.order_id) return falha("ja_chamado", "Essa entrega já foi chamada.", 409);
    const nome = texto(corpo.nome, 80);
    const telefone = telefoneE164(texto(corpo.telefone, 30));
    if (nome.length < 2) return falha("nome_invalido", "Informe o nome de quem vai receber.", 400);
    if (!telefone) return falha("telefone_invalido", "Telefone inválido. Use DDD + número, por exemplo (31) 99999-9999.", 400);
    if (linha.cotacao_expira_em && Date.parse(linha.cotacao_expira_em) < Date.now()) {
      return provedor === "uber" ? falha("expired_quote", mensagemErroUber("expired_quote"), 409) : falha("ERR_QUOTATION_EXPIRED", mensagemErroLalamove("ERR_QUOTATION_EXPIRED"), 409);
    }
    if (provedor === "uber") {
      const cliente = uber();
      if (!cliente) return falha("nao_configurado", mensagemErroUber("nao_configurado"), 503);
      let entrega;
      try {
        entrega = await cliente.criar({
          quoteId: String(linha.quotation_id),
          coleta: COLETA,
          destino: { lat: linha.lat, lng: linha.lng, endereco: `${linha.endereco}, Sabará - MG, Brasil` },
          nome,
          telefone,
          observacao: [linha.complemento, linha.codigo ? `Pedido ${linha.codigo}` : ""].filter(Boolean).join(" · ") || undefined,
          idExterno: linha.id,
          simularEntregador: modoTeste("uber"),
        });
      } catch (e) {
        return erroDoUber(e);
      }
      const preco = precoUber(entrega.fee, entrega.currency);
      const motorista = entregadorUber(entrega.courier);
      await db.prepare("UPDATE entrega_lalamove SET cliente_nome = ?, cliente_telefone = ?, order_id = ?, status = ?, driver_nome = ?, driver_telefone = ?, driver_placa = ?, driver_veiculo = ?, share_link = ?, preco_total = COALESCE(?, preco_total), moeda = COALESCE(?, moeda), sandbox = ?, erro = NULL, atualizado_em = ? WHERE id = ?")
        .bind(nome, telefone, entrega.id, entrega.status || "pending", motorista?.nome ?? null, motorista?.telefone ?? null, motorista?.placa ?? null, motorista?.veiculo ?? null,
          entrega.tracking_url || null, preco.total, preco.moeda, entrega.live_mode === true ? 0 : entrega.live_mode === false ? 1 : linha.sandbox, agora, id).run();
    } else {
      let pedidoLalamove;
      try {
        pedidoLalamove = await chamarEntregador({
          quotationId: String(linha.quotation_id),
          stopColeta: String(linha.stop_coleta),
          stopEntrega: String(linha.stop_entrega),
          nome,
          telefone,
          observacao: [linha.complemento, linha.codigo ? `Pedido ${linha.codigo}` : ""].filter(Boolean).join("\r\n") || undefined,
          metadata: { origem: "site-uniao-farma", entregaId: linha.id, ...(linha.codigo ? { codigo: linha.codigo } : {}) },
        });
      } catch (e) {
        return erroDaLalamove(e);
      }
      const preco = pedidoLalamove.priceBreakdown;
      await db.prepare("UPDATE entrega_lalamove SET cliente_nome = ?, cliente_telefone = ?, order_id = ?, status = ?, driver_id = ?, share_link = ?, preco_total = COALESCE(?, preco_total), moeda = COALESCE(?, moeda), preco_json = COALESCE(?, preco_json), erro = NULL, atualizado_em = ? WHERE id = ?")
        .bind(nome, telefone, pedidoLalamove.orderId, pedidoLalamove.status || "ASSIGNING_DRIVER", pedidoLalamove.driverId || null, pedidoLalamove.shareLink || null,
          typeof preco?.total === "string" ? preco.total : null, typeof preco?.currency === "string" ? preco.currency : null, preco ? JSON.stringify(preco) : null, agora, id).run();
    }
  } else if (acao === "atualizar") {
    if (!linha.order_id) return falha("sem_pedido", "Essa entrega ainda não foi chamada.", 409);
    if (provedor === "uber") {
      const cliente = uber();
      if (!cliente) return falha("nao_configurado", mensagemErroUber("nao_configurado"), 503);
      let entrega;
      try {
        entrega = await cliente.consultar(linha.order_id);
      } catch (e) {
        return erroDoUber(e);
      }
      const motorista = entregadorUber(entrega?.courier);
      await db.prepare("UPDATE entrega_lalamove SET status = ?, driver_nome = COALESCE(?, driver_nome), driver_telefone = COALESCE(?, driver_telefone), driver_placa = COALESCE(?, driver_placa), driver_veiculo = COALESCE(?, driver_veiculo), share_link = COALESCE(?, share_link), erro = NULL, atualizado_em = ? WHERE id = ?")
        .bind(entrega?.status || linha.status, motorista?.nome ?? null, motorista?.telefone ?? null, motorista?.placa ?? null, motorista?.veiculo ?? null, entrega?.tracking_url || null, agora, id).run();
    } else {
      let pedidoLalamove;
      try {
        pedidoLalamove = await consultarPedido(linha.order_id);
      } catch (e) {
        return erroDaLalamove(e);
      }
      const driverId = pedidoLalamove?.driverId || "";
      let entregador: { name?: string; phone?: string; plateNumber?: string } | null = null;
      if (driverId) {
        // Os dados do entregador só ficam disponíveis depois que ele aceita; até lá a Lalamove responde erro.
        entregador = await consultarEntregador(linha.order_id, driverId).catch(() => null);
      }
      await db.prepare("UPDATE entrega_lalamove SET status = ?, driver_id = ?, driver_nome = COALESCE(?, driver_nome), driver_telefone = COALESCE(?, driver_telefone), driver_placa = COALESCE(?, driver_placa), share_link = COALESCE(?, share_link), erro = NULL, atualizado_em = ? WHERE id = ?")
        .bind(pedidoLalamove?.status || linha.status, driverId || null, entregador?.name || null, entregador?.phone || null, entregador?.plateNumber || null, pedidoLalamove?.shareLink || null, agora, id).run();
    }
  } else if (acao === "cancelar") {
    if (!linha.order_id) return falha("sem_pedido", "Essa entrega ainda não foi chamada.", 409);
    if (provedor === "uber") {
      const cliente = uber();
      if (!cliente) return falha("nao_configurado", mensagemErroUber("nao_configurado"), 503);
      if (!UBER_CANCELAVEL.has(linha.status)) return falha("noncancelable_delivery", mensagemErroUber("noncancelable_delivery"), 409);
      let entrega;
      try {
        entrega = await cliente.cancelar(linha.order_id);
      } catch (e) {
        return erroDoUber(e);
      }
      await db.prepare("UPDATE entrega_lalamove SET status = ?, atualizado_em = ? WHERE id = ?").bind(entrega?.status || "canceled", agora, id).run();
    } else {
      try {
        await cancelarPedido(linha.order_id);
      } catch (e) {
        return erroDaLalamove(e);
      }
      await db.prepare("UPDATE entrega_lalamove SET status = 'CANCELED', atualizado_em = ? WHERE id = ?").bind(agora, id).run();
    }
  } else {
    return falha("acao_invalida", "Ação inválida.", 400);
  }
  const atualizada = await buscar(db, id);
  return json({ ok: true, entrega: atualizada ? publico(atualizada) : null });
}
