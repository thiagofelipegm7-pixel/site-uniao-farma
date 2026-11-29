import type { Unit } from "../../site-config";

/**
 * DADOS DE EXEMPLO — não é estoque real da Fátima nem do Itacolomi.
 * Só existe neste rascunho para mostrar como o site funcionaria com as 3 lojas.
 * A disponibilidade da Nações Unidas vem do catálogo real.
 */
export const ESTOQUE_EXEMPLO_AVISO = "dados de exemplo";

export const RASCUNHO_LOJA_STORAGE_KEY = "uf_rascunho_loja";

export type LojaRascunho = Unit["id"];
export type StatusExemplo = "disponivel" | "consultar" | "indisponivel";

/** Bairros de exemplo que apontam para uma loja. */
export const BAIRROS_RASCUNHO: { bairro: string; loja: LojaRascunho }[] = [
  { bairro: "Nossa Senhora de Fátima", loja: "fatima" },
  { bairro: "Jardim Vitória", loja: "fatima" },
  { bairro: "Nações Unidas", loja: "nacoes" },
  { bairro: "General Carneiro", loja: "nacoes" },
  { bairro: "Itacolomi", loja: "itacolomi" },
];

export const ROTULO_LOJA: Record<LojaRascunho, string> = {
  fatima: "Fátima",
  nacoes: "Nações",
  itacolomi: "Itacolomi",
};

export const ROTULO_LOJA_LONGO: Record<LojaRascunho, string> = {
  fatima: "Fátima",
  nacoes: "Nações Unidas",
  itacolomi: "Itacolomi",
};

/**
 * Situação inventada por slug, só para Fátima e Itacolomi.
 * Os slugs existem no catálogo real da Nações Unidas.
 */
export const ESTOQUE_EXEMPLO: Record<"fatima" | "itacolomi", Record<string, StatusExemplo>> = {
  fatima: {
    "carmed-cereja-10-g": "disponivel",
    "banho-de-creme-bioextratus-pos-quimica-1kg": "disponivel",
    "bepantriz-50mg-pomada-30g": "consultar",
    "aptamil-1-800-g": "indisponivel",
    "colgate-plax-ice-infnit-500ml": "disponivel",
    "agua-micelar-sol-5em1-200ml-elseve": "consultar",
    "balsamo-dove-concentrado-pes": "indisponivel",
    "carmed-fini-beijos-10g": "disponivel",
    "carmed-acido-hialuronico-10g": "consultar",
    "aptamil-2-800-g": "indisponivel",
  },
  itacolomi: {
    "carmed-cereja-10-g": "consultar",
    "banho-de-creme-bioextratus-pos-quimica-1kg": "disponivel",
    "bepantriz-50mg-pomada-30g": "disponivel",
    "aptamil-1-800-g": "disponivel",
    "colgate-plax-ice-infnit-500ml": "consultar",
    "agua-micelar-sol-5em1-200ml-elseve": "indisponivel",
    "balsamo-dove-concentrado-pes": "disponivel",
    "carmed-fini-beijos-10g": "consultar",
    "carmed-acido-hialuronico-10g": "disponivel",
    "aptamil-2-800-g": "consultar",
  },
};

export const SLUGS_RASCUNHO = [
  "carmed-cereja-10-g",
  "banho-de-creme-bioextratus-pos-quimica-1kg",
  "bepantriz-50mg-pomada-30g",
  "aptamil-1-800-g",
  "colgate-plax-ice-infnit-500ml",
  "agua-micelar-sol-5em1-200ml-elseve",
  "balsamo-dove-concentrado-pes",
  "carmed-fini-beijos-10g",
  "carmed-acido-hialuronico-10g",
  "aptamil-2-800-g",
] as const;

export function lojaValida(valor: string | null | undefined): LojaRascunho | null {
  if (valor === "fatima" || valor === "nacoes" || valor === "itacolomi") return valor;
  return null;
}

export function lojaDoBairro(bairro: string): LojaRascunho | null {
  return BAIRROS_RASCUNHO.find((item) => item.bairro === bairro)?.loja ?? null;
}
