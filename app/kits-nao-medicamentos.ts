import { nomeDeExibicao } from "./nome-exibicao";
import { slugify, type CatalogoItem } from "./nacoes-unidas/produtos/catalogo";
import { fotoDoProduto } from "./nacoes-unidas/produtos/imagens";
import type { FaixaPromocaoQuantidade, PromocaoQuantidade } from "./promocao-quantidade-tipos";

export type ItemKitPronto = {
  slug: string;
  nome: string;
  categoria: string;
  precoCentavos: number;
  foto: string;
};

export type KitPronto = {
  id: string;
  titulo: string;
  subtitulo: string;
  itens: ItemKitPronto[];
  totalCentavos: number;
};

export type PromocaoLeveMaisPublica = {
  slug: string;
  nome: string;
  categoria: string;
  precoUnitarioBaseCentavos: number;
  foto: string | null;
  faixas: FaixaPromocaoQuantidade[];
};

const TERMOS_NBCAL = /\b(formula infantil|composto lacteo|nan\s?\d|aptamil|nestogeno|pregomin|neocate|enfamil|milupa|similac|mamadeira|chupeta|bico de silicone|bico ortodontico)\b/i;

function normalizar(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Regra do Projeto 73: apenas itens que NÃO são medicamento (inclusive MIP fora)
 * e que respeitam a NBCAL (sem fórmulas infantis, compostos lácteos, mamadeiras ou chupetas).
 */
export function ehPermitidoEmKit(
  item: Pick<CatalogoItem, "nome" | "categoria" | "isMIP" | "esgotado">,
): boolean {
  if (item.esgotado || item.isMIP) return false;
  if (normalizar(item.categoria) === "medicamentos") return false;
  if (TERMOS_NBCAL.test(normalizar(item.nome))) return false;
  return true;
}

type DefinicaoKit = {
  id: string;
  titulo: string;
  subtitulo: string;
  slots: Array<{ rotulo: string; termos: string[] }>;
};

const DEFINICOES_KITS: DefinicaoKit[] = [
  {
    id: "higiene-diaria",
    titulo: "Kit Higiene Diária",
    subtitulo: "Essenciais do banho e higiene pessoal, sem medicamentos.",
    slots: [
      { rotulo: "Sabonete", termos: ["sabonete"] },
      { rotulo: "Shampoo", termos: ["shampoo", "xampu"] },
      { rotulo: "Creme dental", termos: ["creme dental", "pasta de dente"] },
    ],
  },
  {
    id: "cuidado-infantil",
    titulo: "Kit Cuidado Infantil",
    subtitulo: "Fraldas, lenços e cuidado externo respeitando a NBCAL.",
    slots: [
      { rotulo: "Fralda", termos: ["fralda"] },
      { rotulo: "Lenço umedecido", termos: ["lenco umedecido", "lenco"] },
      { rotulo: "Pomada preventiva", termos: ["pomada", "assadura", "bepantol", "hipoglos"] },
    ],
  },
  {
    id: "protecao-pele",
    titulo: "Kit Proteção & Pele",
    subtitulo: "Cuidados diários com a pele e proteção solar.",
    slots: [
      { rotulo: "Protetor solar", termos: ["protetor solar", "bloqueador solar", "fps"] },
      { rotulo: "Hidratante", termos: ["hidratante", "locao"] },
      { rotulo: "Desodorante", termos: ["desodorante"] },
    ],
  },
  {
    id: "cuidado-bucal",
    titulo: "Kit Cuidado Bucal",
    subtitulo: "Higiene bucal completa com preço publicado item a item.",
    slots: [
      { rotulo: "Escova dental", termos: ["escova dental", "escova de dente"] },
      { rotulo: "Creme dental", termos: ["creme dental"] },
      { rotulo: "Enxaguante bucal", termos: ["enxaguante", "antisseptico bucal"] },
    ],
  },
];

/** Monta os kits curados a partir do sortimento real em estoque e com foto. */
export function montarKitsNaoMedicamentos(catalogo: readonly CatalogoItem[]): KitPronto[] {
  const elegiveis = catalogo
    .filter((item) => ehPermitidoEmKit(item) && item.preco > 0 && Boolean(fotoDoProduto(item.nome)))
    .map((item) => ({
      item,
      chave: normalizar(nomeDeExibicao(item.nome)),
      slug: slugify(item.nome),
      foto: fotoDoProduto(item.nome) as string,
    }));

  const kits: KitPronto[] = [];

  for (const def of DEFINICOES_KITS) {
    const usados = new Set<string>();
    const itensKit: ItemKitPronto[] = [];

    for (const slot of def.slots) {
      const candidato = elegiveis
        .filter((c) => !usados.has(c.slug) && slot.termos.some((t) => c.chave.includes(t)))
        .sort((a, b) => a.item.preco - b.item.preco)[0];
      if (!candidato) continue;
      usados.add(candidato.slug);
      itensKit.push({
        slug: candidato.slug,
        nome: nomeDeExibicao(candidato.item.nome),
        categoria: candidato.item.categoria,
        precoCentavos: Math.round(candidato.item.preco * 100),
        foto: candidato.foto,
      });
    }

    if (itensKit.length >= 2) {
      kits.push({
        id: def.id,
        titulo: def.titulo,
        subtitulo: def.subtitulo,
        itens: itensKit,
        totalCentavos: itensKit.reduce((soma, it) => soma + it.precoCentavos, 0),
      });
    }
  }

  return kits;
}

/** Filtra regras "leve mais" para exibir publicamente apenas não medicamentos permitidos. */
export function filtrarLeveMaisNaoMedicamentos(
  promocoes: readonly PromocaoQuantidade[],
  catalogo: readonly CatalogoItem[],
): PromocaoLeveMaisPublica[] {
  const porSlug = new Map(catalogo.map((item) => [slugify(item.nome), item]));
  const saida: PromocaoLeveMaisPublica[] = [];

  for (const promo of promocoes) {
    const item = porSlug.get(promo.slug);
    const faixas = promo.faixas ?? [];
    if (!item || !ehPermitidoEmKit(item) || item.preco <= 0 || !faixas.length) continue;
    saida.push({
      slug: promo.slug,
      nome: nomeDeExibicao(item.nome),
      categoria: item.categoria,
      precoUnitarioBaseCentavos: Math.round(item.preco * 100),
      foto: fotoDoProduto(item.nome) ?? null,
      faixas,
    });
  }

  return saida;
}
