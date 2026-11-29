import { UNITS, type Unit } from "../site-config";

/** Chave no navegador para lembrar a loja escolhida no painel interno. */
export const PAINEL_LOJA_STORAGE_KEY = "painel-loja";

/** Lojas que a equipe pode escolher no painel. */
export const LOJAS_PAINEL: Unit["id"][] = ["fatima", "nacoes", "itacolomi"];

/**
 * Só a Nações Unidas envia o catálogo e o estoque para o site hoje.
 * Fátima e Itacolomi ainda não têm integração — o painel não deve inventar números.
 */
export const LOJAS_PAINEL_COM_ESTOQUE: readonly Unit["id"][] = ["nacoes"];

export const AVISO_ESTOQUE_PAINEL =
  "Estoque desta loja ainda não está integrado";

/** Telas que mostram estoque, catálogo, pedidos ou entregas de uma loja. Sem integração, o aviso entra no lugar dos dados. */
export const ROTAS_PAINEL_COM_ESTOQUE = [
  "/interno/estoque",
  "/interno/catalogo",
  "/interno/fotos",
  "/interno/revisao",
  "/interno/vendas",
  "/interno/entregas",
  "/interno/pedidos",
  "/interno/pre-vendas",
  "/interno/cestas",
  "/interno/recompra",
  "/interno/metricas",
  "/interno/crm",
] as const;

export function lojaPainelValida(valor: string | null | undefined): Unit["id"] | null {
  if (!valor) return null;
  return LOJAS_PAINEL.includes(valor as Unit["id"]) ? (valor as Unit["id"]) : null;
}

export function unitDaLojaPainel(id: Unit["id"]): Unit {
  const unit = UNITS.find((item) => item.id === id);
  if (!unit) throw new Error(`Loja do painel desconhecida: ${id}`);
  return unit;
}

export function lojaPainelTemEstoque(id: Unit["id"]): boolean {
  return LOJAS_PAINEL_COM_ESTOQUE.includes(id);
}

export function rotaPainelPrecisaEstoque(pathname: string): boolean {
  const path = pathname.replace(/\/$/, "") || "/";
  return ROTAS_PAINEL_COM_ESTOQUE.some((rota) => path === rota || path.startsWith(`${rota}/`));
}

export function rotuloLojaPainel(id: Unit["id"]): string {
  return unitDaLojaPainel(id).legalLabel;
}

/** Rótulo curto para caber no seletor compacto. O nome completo vai no title e no aria-label. */
export const ROTULO_CURTO_LOJA_PAINEL: Record<Unit["id"], string> = {
  fatima: "Fátima",
  nacoes: "Nações",
  itacolomi: "Itacolomi",
};

export function rotuloCurtoLojaPainel(id: Unit["id"]): string {
  return ROTULO_CURTO_LOJA_PAINEL[id];
}
