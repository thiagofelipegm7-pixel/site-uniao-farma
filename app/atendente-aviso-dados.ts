/** Textos e validação leve do avise-me, sem catálogo (pode ir no cliente). */

export const TEXTO_CONSENTIMENTO_AVISE =
  "Autorizo a União Farma a guardar meu nome e meu WhatsApp só para me avisar neste número quando este produto chegar. O dado fica até 90 dias, ou até o aviso ser enviado, ou até eu cancelar pelo WhatsApp da loja ou no balcão. Não usamos esses dados para oferta de medicamento nem para outra finalidade.";

export function soDigitos(texto: string): string {
  return texto.replace(/\D/g, "");
}

/** WhatsApp brasileiro: DDD + número, 10 ou 11 dígitos, DDD 11–99. */
export function whatsappValido(texto: string): string | null {
  let d = soDigitos(texto);
  if (d.startsWith("55") && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length !== 10 && d.length !== 11) return null;
  const ddd = Number(d.slice(0, 2));
  if (ddd < 11 || ddd > 99) return null;
  if (d.length === 11 && d[2] !== "9") return null;
  return d;
}

export function formatarWhatsApp(digitos: string): string {
  const d = soDigitos(digitos);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
}
