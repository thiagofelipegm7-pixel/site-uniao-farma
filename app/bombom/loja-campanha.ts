import { buildWhatsAppUrl, SITE_URL, UNITS, type Unit } from "../site-config";

/** Mensagem pronta do QR / do botão principal da campanha do cartão. */
export const BOMBOM_MENSAGEM = "Quero entrar nas ofertas";

export const BOMBOM_UTM = {
  utm_source: "cartao_entrega",
  utm_medium: "impresso",
  utm_campaign: "bombom",
} as const;

/** Quantos cards de oferta a página do cartão mostra (os demais ficam em /ofertas). */
export const BOMBOM_OFERTAS_LIMITE = 12;

export type LojaCampanha = "fatima" | "nacoes-unidas" | "itacolomi";

const LOJA_ALIAS: Record<string, Unit["id"]> = {
  fatima: "fatima",
  "nossa-senhora-de-fatima": "fatima",
  nacoes: "nacoes",
  "nacoes-unidas": "nacoes",
  nacoes_unidas: "nacoes",
  itacolomi: "itacolomi",
};

export function lojaParametroPublico(id: Unit["id"]): LojaCampanha {
  return id === "nacoes" ? "nacoes-unidas" : id;
}

/** Lê o parâmetro `loja` da campanha (aceita também os ids internos do site). */
export function unitFromLojaParam(value: string | string[] | undefined): Unit | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return null;
  const id = LOJA_ALIAS[raw.trim().toLowerCase()];
  return id ? (UNITS.find((unit) => unit.id === id) ?? null) : null;
}

export function bombomWhatsAppUrl(unit: Unit): string {
  return buildWhatsAppUrl(unit, BOMBOM_MENSAGEM, { campaign: "bombom", content: `cartao_${unit.id}` });
}

/** URL impressa no QR de cada loja. */
export function bombomPageUrl(id: Unit["id"]): string {
  const params = new URLSearchParams({ loja: lojaParametroPublico(id), ...BOMBOM_UTM });
  return `${SITE_URL}/bombom?${params.toString()}`;
}

export const LOJAS_DA_CAMPANHA: Unit[] = UNITS.filter((unit) =>
  (["fatima", "nacoes", "itacolomi"] as const).includes(unit.id),
);
