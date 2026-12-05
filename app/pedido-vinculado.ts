// O código de quatro caracteres é usado na busca, não como identificador da separação.
export function idPedidoVinculado(valor: unknown): string | null {
  return typeof valor === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(valor)
    ? valor.toLowerCase()
    : null;
}

export function linkSeparacaoDoPedido(valor: unknown): string | null {
  const pedido = idPedidoVinculado(valor);
  return pedido ? `/interno/separacao?${new URLSearchParams({ pedido })}` : null;
}
