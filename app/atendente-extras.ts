import { soDigitos, whatsappValido, TEXTO_CONSENTIMENTO_AVISE, formatarWhatsApp } from "./atendente-aviso-dados";
export { soDigitos, whatsappValido, TEXTO_CONSENTIMENTO_AVISE, formatarWhatsApp } from "./atendente-aviso-dados";
/**
 * Extras do atendente: avise-me, complementos e temas do painel.
 * Preço e estoque saem só do catálogo. Medicamento, MIP, controlado, NBCAL e fórmula nunca entram.
 */
import { ehItemMedicamento, buscarNoCatalogo, type ProdutoAtendente, type RespostaAtendente, type IntencaoAtendente } from "./atendente-nucleo";
import { carregarCatalogoCompleto, slugify, type CatalogoItem } from "./nacoes-unidas/produtos/catalogo";
import receitaEstatica from "./nacoes-unidas/produtos/dados/receita-nacoes.json" with { type: "json" };
import { ehNbcal } from "./nacoes-unidas/produtos/produto";
import { casaTermo, termosDaConsulta, textoDeBusca } from "./nacoes-unidas/produtos/busca";
import { elegivelParaPares, ehFormulaInfantil } from "./nacoes-unidas/produtos/relacionados";

type RegraComplemento = { se: RegExp; buscas: string[] };

const REGRAS_COMPLEMENTO: RegraComplemento[] = [
  { se: /\b(protetor|fps|sunless|sunfresh|solar)\b/i, buscas: ["creme hidratante", "locao hidratante", "hidratante facial"] },
  { se: /\b(hidratante|cerave|cetaphil|nivea hidrat|loção hidratante|locao hidratante)\b/i, buscas: ["protetor solar", "sabonete"] },
  { se: /\bshampoo\b/i, buscas: ["condicionador"] },
  { se: /\bcondicionador\b/i, buscas: ["shampoo"] },
  { se: /\bfralda\b/i, buscas: ["lenco umedecido", "lenco umedecido", "toalha umedecida"] },
  { se: /\b(lenco umedecido|lencos umedecidos|toalha umedecida|toalhas umedecidas)\b/i, buscas: ["fralda"] },
  { se: /\b(perfume|colonia|colônia|body splash|hidraderm)\b/i, buscas: ["desodorante"] },
  { se: /\bsabonete\b/i, buscas: ["creme hidratante", "locao hidratante"] },
  { se: /\bdesodorante\b/i, buscas: ["body splash", "sabonete"] },
];

function nomesRestritos(): Set<string> {
  const b = receitaEstatica as { receita?: { nome?: string }[]; controlados?: { nome?: string }[]; consulte?: { nome?: string }[] };
  return new Set(
    [...(b.receita ?? []), ...(b.controlados ?? []), ...(b.consulte ?? [])]
      .map((i) => i.nome)
      .filter((n): n is string => typeof n === "string" && n.trim().length > 0),
  );
}

function itemPorSlug(slug: string): CatalogoItem | undefined {
  return carregarCatalogoCompleto().itens.find((i) => slugify(i.nome) === slug);
}

export function produtoElegivelAtendente(item: CatalogoItem): boolean {
  if (ehItemMedicamento(item, nomesRestritos())) return false;
  if (ehNbcal(item.nome) || ehFormulaInfantil(item.nome)) return false;
  return elegivelParaPares({ nome: item.nome, categoria: item.categoria, isMIP: item.isMIP });
}

/** Item esgotado e permitido pode receber o aviso. Medicamento nunca. */
export function produtoPermiteAviseMe(item: CatalogoItem | ProdutoAtendente): boolean {
  if ("categoria" in item && "isMIP" in item) {
    if (ehItemMedicamento(item, nomesRestritos())) return false;
    return item.esgotado === true;
  }
  const cat = itemPorSlug(item.slug);
  if (!cat) return false;
  if (ehItemMedicamento(cat, nomesRestritos())) return false;
  return item.disponivel === false;
}

export type PedidoAviseMe = {
  slug: string;
  nomeCliente: string;
  whatsapp: string;
  consentido: boolean;
};

export type AviseMeValido = {
  slug: string;
  produto: string;
  nome: string;
  whatsapp: string;
};

/** Valida o pedido de aviso. Recusa medicamento e dado incompleto. Não grava nada. */
export function validarPedidoAviseMe(bruto: PedidoAviseMe): { ok: true; valor: AviseMeValido } | { ok: false; erro: string } {
  if (!bruto.consentido) return { ok: false, erro: "consentimento" };
  const nome = bruto.nomeCliente.replace(/\s+/g, " ").trim().slice(0, 80);
  if (nome.length < 2) return { ok: false, erro: "nome" };
  const whatsapp = whatsappValido(bruto.whatsapp);
  if (!whatsapp) return { ok: false, erro: "whatsapp" };
  const slug = bruto.slug.trim().slice(0, 160);
  if (!slug) return { ok: false, erro: "produto" };
  const item = itemPorSlug(slug);
  if (!item) return { ok: false, erro: "produto" };
  if (ehItemMedicamento(item, nomesRestritos())) return { ok: false, erro: "medicamento" };
  if (item.esgotado !== true) return { ok: false, erro: "disponivel" };
  return { ok: true, valor: { slug, produto: item.nome, nome, whatsapp } };
}

function jaNaLista(lista: ProdutoAtendente[], slug: string) {
  return lista.some((p) => p.slug === slug);
}

function candidatosDaBusca(busca: string, origem: CatalogoItem, limite: number): ProdutoAtendente[] {
  const { permitidos } = buscarNoCatalogo(busca, 8);
  const saida: ProdutoAtendente[] = [];
  for (const p of permitidos) {
    if (p.slug === slugify(origem.nome)) continue;
    const item = itemPorSlug(p.slug);
    if (!item || !produtoElegivelAtendente(item)) continue;
    saida.push(p);
    if (saida.length >= limite) break;
  }
  return saida;
}

/**
 * 1 ou 2 itens complementares do catálogo real, por regra de categoria/nome (ex.: protetor → hidratante).
 * Nunca medicamento, nunca preço inventado. Se não houver par no catálogo, devolve vazio.
 */
export function sugerirComplementos(slug: string, limite = 2): ProdutoAtendente[] {
  const origem = itemPorSlug(slug);
  if (!origem || !produtoElegivelAtendente(origem)) return [];
  const alvo = `${origem.nome} ${origem.lab} ${origem.categoria}`;
  const buscas: string[] = [];
  for (const regra of REGRAS_COMPLEMENTO) {
    if (regra.se.test(alvo) || regra.se.test(textoDeBusca(alvo))) buscas.push(...regra.buscas);
  }
  if (buscas.length === 0) {
    const cat = origem.categoria;
    if (cat === "Dermocosméticos" || cat === "Cuidado Diário") buscas.push("hidratante", "protetor solar");
    else if (cat === "Perfumes") buscas.push("desodorante", "body splash");
    else if (cat === "Infantil e Gestante") buscas.push("lenco umedecido", "shampoo baby");
    else if (cat === "Beleza") buscas.push("hidratante", "sabonete");
  }
  const saida: ProdutoAtendente[] = [];
  for (const busca of buscas) {
    for (const p of candidatosDaBusca(busca, origem, limite)) {
      if (!jaNaLista(saida, p.slug)) saida.push(p);
      if (saida.length >= limite) return saida;
    }
  }
  return saida;
}

/** Famílias fechadas para "não encontrado", sem guardar o texto digitado. */
const FAMILIAS_NAO_ACHADO: { tema: string; termos: string[] }[] = [
  { tema: "nao_encontrado_protetor", termos: ["protetor", "solar", "fps"] },
  { tema: "nao_encontrado_hidratante", termos: ["hidratante", "hidrata"] },
  { tema: "nao_encontrado_shampoo", termos: ["shampoo"] },
  { tema: "nao_encontrado_condicionador", termos: ["condicionador"] },
  { tema: "nao_encontrado_fralda", termos: ["fralda"] },
  { tema: "nao_encontrado_lenco", termos: ["lenco", "lenço", "umedecido"] },
  { tema: "nao_encontrado_perfume", termos: ["perfume", "colonia", "colônia"] },
  { tema: "nao_encontrado_sabonete", termos: ["sabonete"] },
  { tema: "nao_encontrado_desodorante", termos: ["desodorante"] },
  { tema: "nao_encontrado_infantil", termos: ["fralda", "baby", "bebe", "bebê", "infantil"] },
];

const TEMAS_INTENCAO: Record<IntencaoAtendente, string> = {
  farmacia: "farmacia",
  horarios: "horarios",
  endereco: "endereco",
  entrega: "entrega",
  pedido: "pedido",
  pagamento: "pagamento",
  saudacao: "saudacao",
  produto: "produto",
  outro: "outro",
};

const TEMAS_CATEGORIA: Record<string, string> = {
  Dermocosméticos: "cat_dermocosmeticos",
  Beleza: "cat_beleza",
  "Cuidado Diário": "cat_cuidado_diario",
  "Infantil e Gestante": "cat_infantil",
  Perfumes: "cat_perfumes",
};

export const TEMAS_PERMITIDOS = new Set<string>([
  ...Object.values(TEMAS_INTENCAO),
  ...Object.values(TEMAS_CATEGORIA),
  "foto",
  "produto_nao_encontrado",
  "nao_encontrado_outro",
  ...FAMILIAS_NAO_ACHADO.map((f) => f.tema),
]);

export const ROTULOS_TEMAS: Record<string, string> = {
  farmacia: "Encaminhado ao farmacêutico",
  horarios: "Horários",
  endereco: "Endereços",
  entrega: "Entrega",
  pedido: "Pedidos",
  pagamento: "Pagamento",
  saudacao: "Saudação",
  produto: "Produto encontrado",
  outro: "Outros",
  foto: "Busca por foto",
  produto_nao_encontrado: "Produto não encontrado",
  nao_encontrado_protetor: "Não encontrado: protetor solar",
  nao_encontrado_hidratante: "Não encontrado: hidratante",
  nao_encontrado_shampoo: "Não encontrado: shampoo",
  nao_encontrado_condicionador: "Não encontrado: condicionador",
  nao_encontrado_fralda: "Não encontrado: fralda",
  nao_encontrado_lenco: "Não encontrado: lenço umedecido",
  nao_encontrado_perfume: "Não encontrado: perfume",
  nao_encontrado_sabonete: "Não encontrado: sabonete",
  nao_encontrado_desodorante: "Não encontrado: desodorante",
  nao_encontrado_infantil: "Não encontrado: infantil",
  nao_encontrado_outro: "Não encontrado: outros",
  cat_dermocosmeticos: "Categoria: dermocosméticos",
  cat_beleza: "Categoria: beleza",
  cat_cuidado_diario: "Categoria: cuidado diário",
  cat_infantil: "Categoria: infantil e gestante",
  cat_perfumes: "Categoria: perfumes",
};

function familiaNaoEncontrada(consulta: string): string {
  const termos = termosDaConsulta(consulta);
  if (termos.length === 0) return "nao_encontrado_outro";
  for (const fam of FAMILIAS_NAO_ACHADO) {
    if (fam.termos.some((t) => termos.some((x) => casaTermo(x, t) || x === textoDeBusca(t)))) return fam.tema;
  }
  return "nao_encontrado_outro";
}

/**
 * Temas fechados da resposta, sem o texto da pergunta. Só entra o que está na lista permitida.
 */
export function temasDaResposta(resposta: RespostaAtendente, consulta = "", origem: "texto" | "foto" = "texto"): string[] {
  const temas = new Set<string>();
  const intencaoTema = TEMAS_INTENCAO[resposta.intencao];
  if (intencaoTema) temas.add(intencaoTema);
  if (origem === "foto") temas.add("foto");
  if (resposta.intencao === "produto") {
    if (resposta.produtos.length === 0) {
      temas.add("produto_nao_encontrado");
      temas.add(familiaNaoEncontrada(consulta));
    } else {
      for (const p of resposta.produtos) {
        const item = itemPorSlug(p.slug);
        const cat = item ? TEMAS_CATEGORIA[item.categoria] : undefined;
        if (cat) temas.add(cat);
      }
    }
  }
  return [...temas].filter((t) => TEMAS_PERMITIDOS.has(t));
}

