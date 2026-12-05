/**
 * Dados que o servidor define sozinho para o pedido, sem confiar no navegador:
 * taxa de entrega (pela tabela do bairro) e código de barras (pelo catálogo, a partir do slug do produto).
 * Módulo sem Cloudflare (testável).
 */
import { UNITS } from "./site-config";
import { acharPorSlug, carregarCatalogoCompleto, slugify } from "./nacoes-unidas/produtos/catalogo";
import { eanDaFoto, FOTOS_NACOES } from "./nacoes-unidas/produtos/imagens";

let eanPorSlugFotoCache: Map<string, string> | null = null;
function eanPorSlugFotoMemo(): Map<string, string> {
  if (!eanPorSlugFotoCache) {
    const mapa = new Map<string, string>();
    for (const [nome, ean] of Object.entries(FOTOS_NACOES)) {
      if (/^\d{8,14}$/.test(ean)) mapa.set(slugify(nome), ean);
    }
    eanPorSlugFotoCache = mapa;
  }
  return eanPorSlugFotoCache;
}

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

/** Código de barras (EAN) do produto (catálogo ou receita), usando EAN publicado ou o mapa de fotos oficiais. */
export function eanDoSlug(slug: unknown): string | null {
  if (typeof slug !== "string" || !slug.trim() || slug.length > 200) return null;
  const limpo = slug.trim();
  const achado = acharPorSlug(carregarCatalogoCompleto().itens, limpo);
  if (achado) {
    const direto = achado.ean && /^\d{8,14}$/.test(achado.ean) ? achado.ean : null;
    return direto ?? eanDaFoto(achado.nome);
  }
  return eanPorSlugFotoMemo().get(slugify(limpo)) ?? null;
}
