/**
 * Dados que o cliente digita na cesta e que a equipe vê na fila de separação: nome, endereço, celular e forma de pagamento.
 * Servem só para separar, entregar ou retirar aquele pedido. São apagados quando o pedido é concluído ou cancelado e, de qualquer
 * forma, em 90 dias junto com a pré-venda (R-11, LGPD). Módulo sem Cloudflare (testável).
 */
import { normalizarTelefone } from "./reserva/lembrete-recompra";

export const FORMAS_PAGAMENTO_CLIENTE = ["Pix", "Dinheiro", "Cartão de débito", "Cartão de crédito"] as const;

export const AVISO_DADOS_CLIENTE = "Ao enviar, guardamos seu nome, endereço, celular e forma de pagamento só para separar e entregar este pedido. Apagamos quando o pedido é concluído (no máximo em 90 dias).";

export type ClientePedido = {
  nome: string | null;
  endereco: string | null;
  telefone: string | null;
  pagamento: string | null;
};

const limpar = (valor: unknown, max: number) => (typeof valor === "string" ? valor.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** Valida o que veio da cesta. Campo inválido ou vazio vira null; o pedido nunca é recusado por causa destes dados. */
export function validarCliente(modo: string, bruto: unknown): ClientePedido {
  const vazio: ClientePedido = { nome: null, endereco: null, telefone: null, pagamento: null };
  if (!bruto || typeof bruto !== "object") return vazio;
  const c = bruto as Record<string, unknown>;
  const nome = limpar(c.nome, 80);
  const rua = limpar(c.rua, 120);
  const bairro = limpar(c.bairro, 60);
  const forma = typeof c.pagamento === "string" ? FORMAS_PAGAMENTO_CLIENTE.find((f) => f === c.pagamento) : undefined;
  const troco = Number.isInteger(c.trocoCentavos) && Number(c.trocoCentavos) >= 0 && Number(c.trocoCentavos) <= 100_000_00 ? Number(c.trocoCentavos) : null;
  const reais =
    troco === null
      ? ""
      : troco === 0
      ? " (sem troco)"
      : ` (troco para R$ ${(troco / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })})`;
  return {
    nome: nome.length >= 2 ? nome : null,
    endereco: modo === "casa" && rua.length >= 3 ? [rua, bairro].filter(Boolean).join(", ") : null,
    telefone: normalizarTelefone(c.telefone),
    pagamento: forma ? `${forma}${forma === "Dinheiro" && modo === "casa" ? reais : ""}` : null,
  };
}

/** Valor em dinheiro que o cliente vai entregar ("Dinheiro (troco para R$ 100,00)") → 10000 centavos; sem troco informado → null. */
export function valorPagoDoPagamento(pagamento: string | null | undefined): number | null {
  const m = /troco para R\$\s?([\d.]+,\d{2}|\d+)/.exec(pagamento ?? "");
  if (!m) return null;
  const centavos = Math.round(Number(m[1].replace(/\./g, "").replace(",", ".")) * 100);
  return Number.isInteger(centavos) && centavos > 0 ? centavos : null;
}

/** Troco a devolver: valor entregue menos o total. Negativo = pagamento insuficiente. */
export function trocoCalculado(pagoCentavos: number | null, totalCentavos: number): number | null {
  return pagoCentavos === null ? null : pagoCentavos - totalCentavos;
}

/** "5531912345678" → "(31) 91234-5678". Outro formato volta como veio. */
export function telefoneLegivel(telefone: string | null): string {
  const m = /^55(\d{2})(\d{4,5})(\d{4})$/.exec(telefone ?? "");
  return m ? `(${m[1]}) ${m[2]}-${m[3]}` : telefone ?? "";
}
