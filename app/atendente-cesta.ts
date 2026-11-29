/**
 * Payload da cesta a partir de um card do atendente.
 * Só usa o preço em centavos que veio do catálogo no servidor. Não relê o "R$".
 * Medicamento nunca chega nesse card; mesmo assim recusa preço inválido.
 */
import type { ProdutoAtendente } from "./atendente-nucleo";

export const UNIDADE_ATENDENTE = "nacoes" as const;

export type ItemCestaAtendente = {
  unitId: typeof UNIDADE_ATENDENTE;
  nome: string;
  precoCentavos: number;
  slug: string;
  foto?: string;
};

export function itemCestaDoAtendente(produto: ProdutoAtendente): ItemCestaAtendente | null {
  if (!produto.disponivel) return null;
  if (!produto.nome?.trim() || !produto.slug?.trim()) return null;
  if (!Number.isInteger(produto.precoCentavos) || !(produto.precoCentavos > 0)) return null;
  return {
    unitId: UNIDADE_ATENDENTE,
    nome: produto.nome,
    precoCentavos: produto.precoCentavos,
    slug: produto.slug,
    ...(produto.foto ? { foto: produto.foto } : {}),
  };
}
