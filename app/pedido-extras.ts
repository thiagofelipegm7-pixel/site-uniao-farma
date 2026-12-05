/**
 * Dados que o servidor define sozinho para o pedido, sem confiar no navegador:
 * taxa de entrega (pela tabela do bairro) e código de barras (pelo catálogo, a partir do slug do produto).
 * Módulo sem Cloudflare (testável).
 */
import { UNITS } from "./site-config";
import { acharPorSlug, carregarCatalogoNacoes } from "./nacoes-unidas/produtos/catalogo";

/** Taxa de entrega do bairro, em centavos. Retirada, bairro vazio ou fora da tabela = 0. */
export function taxaEntregaDoBairro(bairro: unknown): number {
  if (typeof bairro !== "string" || !bairro.trim()) return 0;
  const nome = bairro.trim();
  for (const unidade of UNITS) {
    const taxa = unidade.deliveryFees?.[nome];
    if (typeof taxa === "number" && Number.isInteger(taxa) && taxa >= 0 && taxa <= 100_000) return taxa;
  }
  return 0;
}

/** Código de barras (EAN) do produto do catálogo, ou null se o slug não existir ou não tiver EAN válido. */
export function eanDoSlug(slug: unknown): string | null {
  if (typeof slug !== "string" || !slug.trim() || slug.length > 200) return null;
  const achado = acharPorSlug(carregarCatalogoNacoes().itens, slug.trim());
  return achado?.ean && /^\d{8,14}$/.test(achado.ean) ? achado.ean : null;
}
