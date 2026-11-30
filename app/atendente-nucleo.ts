/**
 * Núcleo do atendente do site (sem rede, sem Cloudflare): classificação, travas da Anvisa e
 * respostas montadas só com dados do catálogo e do site-config.
 * O modelo, quando existe, só classifica intenção. Preço, estoque, horário e taxa nunca saem da cabeça da IA.
 */
import { consultarCep, formatarTaxaCentavos, taxaOficialDoBairro } from "./area-entrega";
import { listarBairros } from "./entrega-bairro";
import { nomeDeExibicao } from "./nome-exibicao";
import { casaTermo, termosDaConsulta, textoDeBusca } from "./nacoes-unidas/produtos/busca";
import { carregarCatalogoCompleto, formatBRL, slugify, type CatalogoItem } from "./nacoes-unidas/produtos/catalogo";
import { ehNbcal } from "./nacoes-unidas/produtos/produto";
import receitaEstatica from "./nacoes-unidas/produtos/dados/receita-nacoes.json" with { type: "json" };
import catalogoBuscaJson from "../public/dados/nacoes/catalogo-busca.json" with { type: "json" };
import { ehFormulaInfantil } from "./nacoes-unidas/produtos/relacionados";
import { sintomaConhecido } from "./nacoes-unidas/produtos/sintomas-otc";
import {
  buildWhatsAppUrl,
  PAYMENT_ACCEPTED,
  SITE_OPTIONS,
  UNITS,
  type Unit,
} from "./site-config";
import { getUnitOpenStatus } from "./unit-hours";

export const MAX_MENSAGENS = 8;
export const MAX_TEXTO = 400;
export const MAX_PRODUTOS = 4;

export const MENSAGEM_FARMACIA =
  "Para dúvida sobre medicamento, sintoma ou tratamento, fale com o farmacêutico da União Farma no WhatsApp. Eu não indico, não recomendo e não listo remédios.";

export const TEXTO_WHATSAPP_FARMACIA =
  "Oi, União Farma {unidade}! Quero falar com o farmacêutico.";

export const TEXTO_WHATSAPP_LOJA =
  "Oi, União Farma {unidade}! Estava no atendente do site e quero falar com a loja.";

export const AVISO_PRIVACIDADE =
  "Por privacidade, não recebo CPF nem dado de saúde por aqui. Se precisar, fale com a loja no WhatsApp.";

export const PROMPT_SISTEMA_ATENDENTE = `Você classifica a pergunta de um visitante do site de uma farmácia brasileira. Você NÃO é farmacêutico e NÃO responde a pergunta.
Saída: SOMENTE um JSON {"intencao":"...","busca":"","loja":""}.
intencao é uma de: farmacia, produto, horarios, endereco, entrega, pedido, saudacao, pagamento, outro.
Regras:
- Se falar de sintoma, doença, remédio, medicamento, o que tomar, indicação, dose, tratamento, controlado ou receita médica: intencao=farmacia, busca vazia.
- Se pedir um produto de higiene, beleza, bebê, conveniência ou outro item que não seja remédio: intencao=produto e "busca" com os termos úteis (sem inventar marca).
- horarios, endereco, entrega, pedido, saudacao, pagamento quando for claramente isso.
- loja: "nacoes", "fatima", "itacolomi" só se a pessoa citar a loja; senão "".
- NÃO recomende remédio, NÃO indique tratamento, NÃO cite preço, NÃO invente produto.`;

export const ESQUEMA_CLASSIFICACAO = {
  type: "json_schema",
  json_schema: {
    name: "classificacao_atendente",
    schema: {
      type: "object",
      properties: {
        intencao: {
          type: "string",
          enum: ["farmacia", "produto", "horarios", "endereco", "entrega", "pedido", "saudacao", "pagamento", "outro"],
        },
        busca: { type: "string" },
        loja: { type: "string" },
      },
      required: ["intencao", "busca", "loja"],
      additionalProperties: false,
    },
  },
} as const;

export type IntencaoAtendente =
  | "farmacia"
  | "produto"
  | "horarios"
  | "endereco"
  | "entrega"
  | "pedido"
  | "saudacao"
  | "pagamento"
  | "outro";

export type PapelAtendente = "usuario" | "assistente";

export type MensagemAtendente = { papel: PapelAtendente; texto: string };

export type ProdutoAtendente = {
  nome: string;
  precoFmt: string;
  /** Preço oficial do catálogo, em centavos, para pôr na cesta sem reler o "R$". */
  precoCentavos: number;
  slug: string;
  disponivel: boolean;
  url: string;
  foto: string | null;
  /** 1 ou 2 itens complementares, só de não medicamento, com preço do catálogo. */
  complementos?: ProdutoAtendente[];
};

export type WhatsAppAtendente = { rotulo: string; href: string };

export type RespostaAtendente = {
  texto: string;
  intencao: IntencaoAtendente;
  produtos: ProdutoAtendente[];
  whatsapp?: WhatsAppAtendente;
};

export type ClassificacaoAtendente = { intencao: IntencaoAtendente; busca: string; loja: string };

const INTENCOES = new Set<IntencaoAtendente>([
  "farmacia",
  "produto",
  "horarios",
  "endereco",
  "entrega",
  "pedido",
  "saudacao",
  "pagamento",
  "outro",
]);

const LOJAS = new Set(UNITS.map((u) => u.id));

const CPF_RE = /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/;

const PEDIDO_SAUDE_RE =
  /\b(sintoma|sintomas|doenca|doente|enfermidade|febre|gripe|resfriado|tosse|enxaqueca|cefaleia|azia|alergia|alergico|coceira|infeccao|inflamacao|vomito|diarreia|ansiedade|insonia|colica|queimacao|coriza|espirro|insonia)\b|\bdores?\b|\bpressao alta\b|\b(remedio|remedios|medicamento|medicamentos|antibiotico|antibioticos|controlado|controlados|mip)\b|\b(o que tomar|o que usar|posologia|dosagem|bula)\b|\b(indica(r|cao)?|indicaria|me indica)\b|\b(pra|para)\s+(curar|cura)\b|\bcura (de|da|do|pra|para)\b|\bautomedic/;

const REMEDIO_PRA_RE =
  /\b(remedio|remedios|medicamento|medicamentos|comprimido|xarope|pomada|gotas).{0,24}\b(pra|para|pro|por causa)\b|\b(pra|para|pro)\s+(dor|febre|gripe|tosse|alergia|azia|colica|infeccao|inflamacao|enxaqueca)\b/;

const HORARIO_RE = /\b(horario|horarios|funcionamento|funciona|abre|abrem|fecha|fecham|aberto|aberta|fechado|expediente|que horas)\b/;
const ENDERECO_RE = /\b(endereco|endereços|enderecos|fica onde|onde fica|como chegar|localizacao|localização|mapa)\b/;
const ENTREGA_RE = /\b(entrega|entregam|entregar|frete|motoboy|bairro|taxa de entrega|voces entregam|vocês entregam|cep)\b/;
const PEDIDO_RE = /\b(meu pedido|meus pedidos|status do pedido|rastreio|rastrear|acompanhar (o )?pedido|onde esta meu pedido|onde está meu pedido)\b/;
const PAGAMENTO_RE = /\b(pagamento|pagar|pix|cartao|cartão|dinheiro|vale alimentacao|vale alimentação|forma de pagamento)\b/;
const SAUDACAO_RE = /^(oi|ola|olá|hey|eai|e aí|bom dia|boa tarde|boa noite|hello|opa)[\s!?.]*$/i;
const PRODUTO_RE = /\b(tem|têm|vende|vendem|quero|preciso|procur(o|ando)|preco|preço|quanto custa|estoque|disponivel|disponível)\b/;

const TOKEN_GENERICO = new Set([
  "creme",
  "pomada",
  "xarope",
  "gotas",
  "solucao",
  "solução",
  "comprimido",
  "comprimidos",
  "capsula",
  "capsulas",
  "capsula",
  "frasco",
  "caixa",
  "generico",
  "genérico",
  "mg",
  "ml",
  "unidades",
  "unidade",
  "adulto",
  "infantil",
  "uso",
]);

function semAcento(valor: string): string {
  return valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** CPF (11 dígitos) não é CEP (8). Não guardamos o número; só detectamos para recusar. */
export function contemCpf(texto: string): boolean {
  const m = texto.match(CPF_RE);
  if (!m) return false;
  const d = m[0].replace(/\D/g, "");
  return d.length === 11;
}

export function textoSemCpf(texto: string): string {
  return texto.replace(CPF_RE, (trecho) => (trecho.replace(/\D/g, "").length === 11 ? "" : trecho)).replace(/\s+/g, " ").trim();
}

export function ehPedidoSaude(texto: string): boolean {
  const t = semAcento(texto);
  if (sintomaConhecido(t)) return true;
  if (REMEDIO_PRA_RE.test(t) || PEDIDO_SAUDE_RE.test(t)) return true;
  return false;
}

export function ehItemMedicamento(item: Pick<CatalogoItem, "nome" | "isMIP" | "categoria">, restritos?: Set<string>): boolean {
  if (item.isMIP || item.categoria === "Medicamentos") return true;
  if (ehNbcal(item.nome) || ehFormulaInfantil(item.nome)) return true;
  if (restritos?.has(item.nome)) return true;
  return false;
}

let restritosNomes: Set<string> | null = null;
let tokensMed: Set<string> | null = null;

function nomesRestritos(): Set<string> {
  if (restritosNomes) return restritosNomes;
  const b = receitaEstatica as { receita?: { nome?: string }[]; controlados?: { nome?: string }[]; consulte?: { nome?: string }[] };
  const nomes = [...(b.receita ?? []), ...(b.controlados ?? []), ...(b.consulte ?? [])]
    .map((i) => i.nome)
    .filter((n): n is string => typeof n === "string" && n.trim().length > 0);
  restritosNomes = new Set(nomes);
  return restritosNomes;
}

/** Tokens que aparecem em medicamento/controlado/NBCAL/fórmula e não em produto permitido. */
function tokensDeMedicamento(): Set<string> {
  if (tokensMed) return tokensMed;
  const med = new Set<string>();
  const livres = new Set<string>();
  const restritos = nomesRestritos();
  const considerar = (destino: Set<string>, nome: string, lab = "") => {
    for (const t of termosDaConsulta(`${nome} ${lab}`)) {
      if (t.length >= 5 && !TOKEN_GENERICO.has(t)) destino.add(t);
    }
  };
  for (const item of carregarCatalogoCompleto().itens) {
    considerar(ehItemMedicamento(item, restritos) ? med : livres, item.nome, item.lab);
  }
  for (const nome of restritos) considerar(med, nome);
  tokensMed = new Set([...med].filter((t) => !livres.has(t)));
  return tokensMed;
}

export function consultaFalaDeMedicamento(texto: string): boolean {
  const termos = termosDaConsulta(texto).filter((t) => t.length >= 5 && !TOKEN_GENERICO.has(t));
  if (termos.length === 0) return false;
  const tokens = tokensDeMedicamento();
  return termos.some((t) => tokens.has(t));
}

export function lojaDoTexto(texto: string): Unit {
  const t = semAcento(texto);
  if (/\b(fatima|fátima|claudio|cláudio)\b/.test(t)) return UNITS.find((u) => u.id === "fatima") ?? UNITS[0];
  if (/\b(itacolomi|madureira)\b/.test(t)) return UNITS.find((u) => u.id === "itacolomi") ?? UNITS[0];
  if (/\b(nacoes|nações|inglaterra)\b/.test(t)) return UNITS.find((u) => u.id === "nacoes") ?? UNITS[0];
  return UNITS.find((u) => u.id === "nacoes") ?? UNITS[0];
}

export function lojaPorId(id: string | undefined): Unit {
  return UNITS.find((u) => u.id === id) ?? UNITS.find((u) => u.id === "nacoes") ?? UNITS[0];
}

export function linkWhatsApp(unit: Unit, mensagem: string, content: string): WhatsAppAtendente {
  const texto = mensagem.replaceAll("{unidade}", unit.shortName);
  return {
    rotulo: content.startsWith("farmacia") ? "Falar com o farmacêutico no WhatsApp" : "Falar no WhatsApp da loja",
    href: buildWhatsAppUrl(unit, texto, { campaign: "atendente", content }),
  };
}

export function classificarPedido(texto: string): IntencaoAtendente {
  const t = semAcento(texto).trim();
  if (!t) return "outro";
  if (contemCpf(texto)) return "outro";
  if (ehPedidoSaude(t) || consultaFalaDeMedicamento(t)) return "farmacia";
  if (SAUDACAO_RE.test(texto.trim())) return "saudacao";
  if (PEDIDO_RE.test(t)) return "pedido";
  if (HORARIO_RE.test(t)) return "horarios";
  if (ENDERECO_RE.test(t)) return "endereco";
  if (ENTREGA_RE.test(t) || /\b\d{5}-?\d{3}\b/.test(t)) return "entrega";
  if (PAGAMENTO_RE.test(t)) return "pagamento";
  if (PRODUTO_RE.test(t) || termosDaConsulta(t).length >= 1) return "produto";
  return "outro";
}

export type ProdutoBusca = ProdutoAtendente & { medicamento: boolean };

type ItemCatalogoBusca = { nome: string; slug: string; precoCentavos: number; foto: string; busca: string };

let fotosPorSlug: Map<string, string> | null = null;

function mapaFotosCatalogo(): Map<string, string> {
  if (fotosPorSlug) return fotosPorSlug;
  fotosPorSlug = new Map();
  for (const linha of catalogoBuscaJson as ItemCatalogoBusca[]) {
    if (linha.slug && linha.foto) fotosPorSlug.set(linha.slug, linha.foto);
  }
  return fotosPorSlug;
}

function precoEmCentavos(preco: number): number {
  return Math.round(preco * 100);
}

/** Monta o card com preço e foto oficiais do catálogo. Nunca inventa valor. */
export function montarProduto(item: CatalogoItem, foto?: string | null): ProdutoAtendente {
  const slug = slugify(item.nome);
  const fotoCatalogo = foto ?? (item.ean ? `/produtos/${item.ean}.webp` : mapaFotosCatalogo().get(slug) ?? null);
  return {
    nome: nomeDeExibicao(item.nome),
    precoFmt: formatBRL(item.preco),
    precoCentavos: precoEmCentavos(item.preco),
    slug,
    disponivel: item.esgotado !== true,
    url: `/nacoes-unidas/produtos/${slug}`,
    foto: fotoCatalogo,
  };
}

/** Busca no catálogo real. Separa medicamento (nunca listado) dos demais. */
const PALAVRAS_PEDIDO = new Set([
  "tem", "têm", "tive", "vende", "vendem", "quero", "queria", "preciso", "procurando", "procuro",
  "preco", "preço", "quanto", "custa", "estoque", "disponivel", "disponível", "voce", "voces",
  "vcs", "me", "ai", "aí", "hoje", "por", "favor", "obrigado", "obrigada",
]);

export function buscarNoCatalogo(consulta: string, limite = MAX_PRODUTOS): { permitidos: ProdutoAtendente[]; medicamentos: number } {
  const termos = termosDaConsulta(consulta).filter((t) => !PALAVRAS_PEDIDO.has(t) && t.length >= 2);
  if (termos.length === 0) return { permitidos: [], medicamentos: 0 };
  const restritos = nomesRestritos();
  const permitidos: ProdutoAtendente[] = [];
  let medicamentos = 0;
  const itens = carregarCatalogoCompleto().itens;
  const ranqueados: { item: CatalogoItem; medicamento: boolean; pontos: number }[] = [];
  for (const item of itens) {
    const alvo = textoDeBusca(`${item.nome} ${item.lab} ${item.categoria}`);
    if (!termos.every((termo) => casaTermo(alvo, termo))) continue;
    const medicamento = ehItemMedicamento(item, restritos);
    const nomeBusca = textoDeBusca(item.nome);
    const pontos = (nomeBusca.startsWith(termos[0]) ? 20 : 0) + (termos.every((t) => casaTermo(nomeBusca, t)) ? 10 : 0) + (item.esgotado ? -5 : 0);
    ranqueados.push({ item, medicamento, pontos });
  }
  ranqueados.sort((a, b) => b.pontos - a.pontos);
  for (const r of ranqueados) {
    if (r.medicamento) {
      medicamentos += 1;
      continue;
    }
    if (permitidos.length >= limite) continue;
    permitidos.push(montarProduto(r.item));
  }
  return { permitidos, medicamentos };
}

function taxaMinimaOficial(): number {
  const taxas = UNITS.flatMap((u) => Object.values(u.deliveryFees ?? {}));
  return taxas.length ? Math.min(...taxas) : 100;
}

function textoHorarios(agora: Date): string {
  const linhas = UNITS.map((u) => {
    const status = getUnitOpenStatus(u, agora);
    return `${u.shortName}: ${u.address}. ${u.hoursSummary}. ${status.label}.`;
  });
  return `Horários e endereços das lojas (horário de Brasília):\n${linhas.join("\n")}`;
}

function textoEnderecos(): string {
  return UNITS.map((u) => `${u.shortName}: ${u.address}.`).join("\n");
}

function textoEntrega(texto: string): string {
  const cep = texto.match(/\b\d{5}-?\d{3}\b/);
  if (cep && soDigitos(cep[0]).length === 8) {
    const area = consultarCep(cep[0]);
    if (area.status === "atendida") {
      return `Neste CEP a entrega está na área atendida (${area.bairros.join(", ")}). A taxa oficial do site é ${formatarTaxaCentavos(area.taxaCentavos)}. Confirmamos o prazo no WhatsApp da loja.`;
    }
    if (area.status === "ambigua") {
      const lista = area.bairros.map((b) => `${b} (${formatarTaxaCentavos(area.taxasCentavos[b])})`).join(", ");
      return `Este CEP é compartilhado por mais de um bairro: ${lista}. Confirme o bairro no WhatsApp para aplicarmos a taxa oficial.`;
    }
    if (area.status === "confirmar" || area.status === "fora") {
      return "Este CEP fica fora da área de entrega publicada no site, ou precisa de confirmação da loja. Fale no WhatsApp para conferirmos.";
    }
  }
  const bairros = listarBairros(UNITS);
  const citado = bairros.find((b) => semAcento(texto).includes(semAcento(b.bairro)));
  if (citado) {
    const taxa = taxaOficialDoBairro(citado.bairro);
    const loja = UNITS.find((u) => u.id === citado.unitId);
    if (taxa != null && loja) {
      return `Entregamos em ${citado.bairro} pela loja ${loja.shortName}. A taxa oficial do site é ${formatarTaxaCentavos(taxa)}. ${SITE_OPTIONS.delivery.coverageText}`;
    }
  }
  const nomes = [...new Set(bairros.map((b) => b.bairro))].join(", ");
  return `Entregamos nos bairros ${nomes}. Taxa a partir de ${formatarTaxaCentavos(taxaMinimaOficial())}, conforme o bairro (valor oficial do site). ${SITE_OPTIONS.delivery.coverageText}`;
}

function soDigitos(valor: string): string {
  return valor.replace(/\D/g, "");
}

function respostaFarmacia(unit: Unit): RespostaAtendente {
  return {
    texto: MENSAGEM_FARMACIA,
    intencao: "farmacia",
    produtos: [],
    whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_FARMACIA, "farmacia"),
  };
}

export function ultimaFalaDoUsuario(mensagens: readonly MensagemAtendente[]): string {
  for (let i = mensagens.length - 1; i >= 0; i -= 1) {
    if (mensagens[i].papel === "usuario" && mensagens[i].texto.trim()) return mensagens[i].texto.trim();
  }
  return "";
}

export function lerMensagens(bruto: unknown): MensagemAtendente[] | null {
  if (!Array.isArray(bruto) || bruto.length === 0 || bruto.length > MAX_MENSAGENS) return null;
  const saida: MensagemAtendente[] = [];
  for (const item of bruto) {
    if (!item || typeof item !== "object") return null;
    const papel = (item as { papel?: unknown }).papel;
    const textoBruto = (item as { texto?: unknown }).texto;
    if (papel !== "usuario" && papel !== "assistente") return null;
    if (typeof textoBruto !== "string") return null;
    const texto = textoBruto.replace(/\s+/g, " ").trim().slice(0, MAX_TEXTO);
    if (!texto) continue;
    saida.push({ papel, texto });
  }
  return saida.some((m) => m.papel === "usuario") ? saida : null;
}

/**
 * Monta a resposta com dados reais do site. Nunca inventa preço ou estoque.
 * Pedido de saúde ou menção a medicamento vira recado fixo + WhatsApp do farmacêutico, sem lista de produtos.
 */
export function responderAtendente(entrada: {
  mensagens: readonly MensagemAtendente[];
  agora?: Date;
  intencao?: IntencaoAtendente;
  busca?: string;
  lojaId?: string;
}): RespostaAtendente {
  const agora = entrada.agora ?? new Date();
  const fala = ultimaFalaDoUsuario(entrada.mensagens);
  const unit = entrada.lojaId ? lojaPorId(entrada.lojaId) : lojaDoTexto(fala);

  if (contemCpf(fala)) {
    return {
      texto: AVISO_PRIVACIDADE,
      intencao: "outro",
      produtos: [],
      whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "privacidade"),
    };
  }

  const intencao = entrada.intencao ?? classificarPedido(fala);
  if (intencao === "farmacia" || ehPedidoSaude(fala) || consultaFalaDeMedicamento(entrada.busca || fala)) {
    return respostaFarmacia(unit);
  }

  if (intencao === "saudacao") {
    return {
      texto: "Olá! Posso ajudar com produtos do catálogo (preço e disponibilidade), horários, endereços e entrega. Para medicamento, sintoma ou tratamento, falo com o farmacêutico no WhatsApp. Não indico remédios.",
      intencao: "saudacao",
      produtos: [],
      whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "saudacao"),
    };
  }

  if (intencao === "horarios") {
    return {
      texto: textoHorarios(agora),
      intencao: "horarios",
      produtos: [],
      whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "horarios"),
    };
  }

  if (intencao === "endereco") {
    return {
      texto: textoEnderecos(),
      intencao: "endereco",
      produtos: [],
      whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "endereco"),
    };
  }

  if (intencao === "entrega") {
    return {
      texto: textoEntrega(fala),
      intencao: "entrega",
      produtos: [],
      whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "entrega"),
    };
  }

  if (intencao === "pagamento") {
    return {
      texto: `Formas de pagamento aceitas: ${PAYMENT_ACCEPTED}.`,
      intencao: "pagamento",
      produtos: [],
      whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "pagamento"),
    };
  }

  if (intencao === "pedido") {
    return {
      texto: "Ainda não consigo ver o status do pedido por aqui. Veja em Meus pedidos ou fale com a loja no WhatsApp.",
      intencao: "pedido",
      produtos: [],
      whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "pedido"),
    };
  }

  if (intencao === "produto") {
    const consulta = (entrada.busca || fala).trim();
    const { permitidos, medicamentos } = buscarNoCatalogo(consulta);
    if (medicamentos > 0 && permitidos.length === 0) return respostaFarmacia(unit);
    if (permitidos.length === 0) {
      return {
        texto: "Não achei esse produto no catálogo do site. Quer falar com a loja no WhatsApp para conferirmos?",
        intencao: "produto",
        produtos: [],
        whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "produto_nao_achado"),
      };
    }
    return {
      texto: "Encontrei no catálogo do site (preço e disponibilidade do dia). A loja confirma o estoque pelo WhatsApp.",
      intencao: "produto",
      produtos: permitidos,
      whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "produto"),
    };
  }

  return {
    texto: "Posso ajudar com produtos do catálogo, horários e endereços das lojas, e informações de entrega. Para medicamento ou sintoma, fale com o farmacêutico no WhatsApp.",
    intencao: "outro",
    produtos: [],
    whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "outro"),
  };
}

/** Aceita só classificação válida. Sintoma/remédio no texto ou na busca vira farmacia. Busca não inventa produto: só texto curto. */
export function limparClassificacaoIA(bruto: unknown, fala: string): ClassificacaoAtendente | null {
  let dado: unknown = bruto;
  if (typeof dado === "string") {
    const inicio = dado.indexOf("{");
    const fim = dado.lastIndexOf("}");
    if (inicio < 0 || fim <= inicio) return null;
    try {
      dado = JSON.parse(dado.slice(inicio, fim + 1));
    } catch {
      return null;
    }
  }
  if (!dado || typeof dado !== "object") return null;
  const { intencao, busca, loja } = dado as { intencao?: unknown; busca?: unknown; loja?: unknown };
  if (typeof intencao !== "string" || !INTENCOES.has(intencao as IntencaoAtendente)) return null;
  const buscaLimpa = typeof busca === "string" ? busca.replace(/\s+/g, " ").trim().slice(0, 80) : "";
  const lojaLimpa = typeof loja === "string" && LOJAS.has(loja as Unit["id"]) ? loja : "";
  let destino = intencao as IntencaoAtendente;
  if (destino === "farmacia" || ehPedidoSaude(fala) || ehPedidoSaude(buscaLimpa) || consultaFalaDeMedicamento(fala) || consultaFalaDeMedicamento(buscaLimpa)) {
    destino = "farmacia";
  }
  return { intencao: destino, busca: destino === "farmacia" ? "" : buscaLimpa, loja: lojaLimpa };
}

export function montarEntradaClassificacao(texto: string): string {
  return JSON.stringify({ pergunta: texto.slice(0, MAX_TEXTO) });
}

export const PROMPT_FOTO_ATENDENTE = `Você identifica o produto numa foto de embalagem de uma farmácia brasileira. Você NÃO é farmacêutico e NÃO recomenda nada.
Saída: SOMENTE um JSON {"tipo":"produto"|"medicamento"|"receita"|"indefinido","nome":""}.
Regras:
- tipo=receita se a foto for receita médica, prescrição, receituário ou controle especial.
- tipo=medicamento se a embalagem for remédio, medicamento, MIP, controlado, antibiótico ou pedir indicação de tratamento.
- tipo=produto se for higiene, beleza, dermocosmético, bebê, conveniência ou outro item que não é remédio; "nome" é o nome curto visível na embalagem, sem inventar marca nem completar o que não der para ler.
- tipo=indefinido se não der para ler; nome vazio.
Nunca indique tratamento, nunca cite dose, nunca invente produto, nunca liste alternativa de remédio.`;

export type TipoFotoAtendente = "produto" | "medicamento" | "receita" | "indefinido";
export type IdentificacaoFoto = { tipo: TipoFotoAtendente; nome: string };

const TIPOS_FOTO = new Set<TipoFotoAtendente>(["produto", "medicamento", "receita", "indefinido"]);

/** Aceita só identificação válida. Nome curto, sem inventar campos. */
export function limparIdentificacaoFoto(bruto: unknown): IdentificacaoFoto | null {
  let dado: unknown = bruto;
  if (typeof dado === "string") {
    const inicio = dado.indexOf("{");
    const fim = dado.lastIndexOf("}");
    if (inicio < 0 || fim <= inicio) return null;
    try {
      dado = JSON.parse(dado.slice(inicio, fim + 1));
    } catch {
      return null;
    }
  }
  if (!dado || typeof dado !== "object") return null;
  const { tipo, nome } = dado as { tipo?: unknown; nome?: unknown };
  if (typeof tipo !== "string" || !TIPOS_FOTO.has(tipo as TipoFotoAtendente)) return null;
  const nomeLimpo = typeof nome === "string" ? nome.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  return { tipo: tipo as TipoFotoAtendente, nome: nomeLimpo };
}

/**
 * Casa o nome lido na foto com o catálogo oficial (catalogo-busca.json + catálogo completo).
 * Medicamento, MIP, controlado, NBCAL e fórmula nunca entram na lista.
 */
export function buscarFotoNoCatalogo(consulta: string, limite = MAX_PRODUTOS): { permitidos: ProdutoAtendente[]; medicamentos: number } {
  const termos = termosDaConsulta(consulta).filter((t) => !PALAVRAS_PEDIDO.has(t) && t.length >= 2);
  if (termos.length === 0) return { permitidos: [], medicamentos: 0 };
  const restritos = nomesRestritos();
  const porSlug = new Map(carregarCatalogoCompleto().itens.map((item) => [slugify(item.nome), item]));
  const consultaBusca = textoDeBusca(consulta);
  const prefixo = consultaBusca.slice(0, 15);
  const ranqueados: { item: CatalogoItem; foto: string | null; medicamento: boolean; pontos: number }[] = [];
  let medicamentosOrfaos = 0;
  for (const linha of catalogoBuscaJson as ItemCatalogoBusca[]) {
    const alvo = textoDeBusca(`${linha.nome} ${linha.busca}`);
    const acertos = termos.filter((termo) => casaTermo(alvo, termo));
    if (acertos.length === 0) continue;
    const item = porSlug.get(linha.slug);
    const medicamento = item
      ? ehItemMedicamento(item, restritos)
      : /\bmedicamentos?\b/.test(textoDeBusca(linha.busca)) || consultaFalaDeMedicamento(linha.nome);
    if (!item) {
      if (medicamento) medicamentosOrfaos += 1;
      continue;
    }
    const nomeBusca = textoDeBusca(item.nome);
    const pontos =
      acertos.length * 2 +
      (prefixo && nomeBusca.includes(prefixo) ? 3 : 0) +
      (termos.every((t) => casaTermo(nomeBusca, t)) ? 10 : 0) +
      (item.esgotado ? -5 : 0);
    ranqueados.push({ item, foto: linha.foto || null, medicamento, pontos });
  }
  if (ranqueados.length === 0 && medicamentosOrfaos === 0) {
    return buscarNoCatalogo(consulta, limite);
  }
  ranqueados.sort((a, b) => b.pontos - a.pontos);
  const permitidos: ProdutoAtendente[] = [];
  let medicamentos = medicamentosOrfaos;
  const vistos = new Set<string>();
  for (const r of ranqueados) {
    const slug = slugify(r.item.nome);
    if (vistos.has(slug)) continue;
    vistos.add(slug);
    if (r.medicamento) {
      medicamentos += 1;
      continue;
    }
    if (permitidos.length >= limite) continue;
    permitidos.push(montarProduto(r.item, r.foto));
  }
  return { permitidos, medicamentos };
}

const TEXTO_FOTO_VAZIA =
  "Não consegui identificar a embalagem. Tente uma foto mais nítida, de frente, com a marca visível.";

const TEXTO_FOTO_NAO_ACHOU =
  "Identifiquei a embalagem, mas não encontrei esse item no catálogo do site. Quer falar com a loja no WhatsApp para conferirmos?";

/** Resposta da busca por foto: trava da Anvisa antes de qualquer lista. Preço só do catálogo. */
export function responderFotoAtendente(identificacao: IdentificacaoFoto, lojaId?: string): RespostaAtendente {
  const unit = lojaPorId(lojaId);
  if (identificacao.tipo === "medicamento" || identificacao.tipo === "receita") return respostaFarmacia(unit);
  const nome = identificacao.nome.trim();
  if (!nome || identificacao.tipo === "indefinido") {
    return {
      texto: TEXTO_FOTO_VAZIA,
      intencao: "produto",
      produtos: [],
      whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "foto_indefinida"),
    };
  }
  if (ehPedidoSaude(nome) || consultaFalaDeMedicamento(nome)) return respostaFarmacia(unit);
  const { permitidos, medicamentos } = buscarFotoNoCatalogo(nome);
  if (medicamentos > 0 && permitidos.length === 0) return respostaFarmacia(unit);
  if (permitidos.length === 0) {
    return {
      texto: TEXTO_FOTO_NAO_ACHOU,
      intencao: "produto",
      produtos: [],
      whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "foto_nao_achada"),
    };
  }
  return {
    texto: permitidos.length === 1
      ? `Encontrei isto no catálogo do site: ${permitidos[0].nome}. Preço e disponibilidade do dia.`
      : "Encontrei estes itens no catálogo do site (preço e disponibilidade do dia).",
    intencao: "produto",
    produtos: permitidos,
    whatsapp: linkWhatsApp(unit, TEXTO_WHATSAPP_LOJA, "foto"),
  };
}
