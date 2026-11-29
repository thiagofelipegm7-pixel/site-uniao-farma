"use client";

import { useState, type FormEvent } from "react";

export type PedidoVinculado = {
  id: string;
  codigo: string;
  modo: string;
  totalCentavos: number;
  status: string;
  criadoEm: string;
};

const VALOR = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const DATA = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const ESTADO: Record<string, string> = {
  nova: "Novo", atendimento: "Em atendimento", concluida: "Concluído", cancelada: "Cancelado",
};

export function resumoPedido(pedido: PedidoVinculado) {
  return [
    pedido.modo === "casa" ? "Entrega" : "Retirada",
    VALOR.format(pedido.totalCentavos / 100),
    ESTADO[pedido.status] ?? pedido.status,
  ].join(" · ");
}

export default function CrmPedido({ conversa, pedido, bloqueado, vincular }: {
  conversa: string;
  pedido: PedidoVinculado | null;
  bloqueado: boolean;
  vincular: (id: string) => Promise<boolean>;
}) {
  const [codigo, setCodigo] = useState("");
  const [resultados, setResultados] = useState<PedidoVinculado[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [erro, setErro] = useState("");

  async function buscar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBuscando(true);
    setErro("");
    setResultados(null);
    try {
      const params = new URLSearchParams({ id: conversa, pedido: codigo.toUpperCase() });
      const response = await fetch(`/api/interno/crm?${params}`, { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.erro || "Falha ao buscar o pedido.");
      setResultados(body.pedidos);
    } catch (error) {
      setErro(error instanceof Error ? error.message : "Falha ao buscar o pedido.");
    } finally {
      setBuscando(false);
    }
  }

  return (
    <section className="crm-pedido" aria-label="Pedido da conversa">
      {pedido && <button type="button" disabled={bloqueado} onClick={() => void vincular("")}>Desvincular pedido</button>}
      <form onSubmit={buscar}>
        <label htmlFor="crm-codigo-pedido">Código do pedido</label>
        <input id="crm-codigo-pedido" value={codigo} placeholder="Ex. UF01" maxLength={4} disabled={buscando || bloqueado} onChange={(event) => {
          setCodigo(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""));
          setResultados(null);
        }} />
        <button disabled={bloqueado || buscando || codigo.length !== 4}>{buscando ? "Buscando…" : "Buscar"}</button>
      </form>
      {erro && <p role="alert">{erro}</p>}
      {resultados && resultados.length === 0 && <p role="status">Nenhum pedido com esse código nesta unidade.</p>}
      {resultados && resultados.length > 0 && <ul>
        {resultados.map((item) => (
          <li key={item.id}>
            <span><strong>{item.codigo}</strong> · {resumoPedido(item)} {item.criadoEm && <>· {DATA.format(Date.parse(item.criadoEm))}</>}</span>
            <button type="button" disabled={bloqueado || pedido?.id === item.id} onClick={async () => {
              if (await vincular(item.id)) setResultados(null);
            }}>{pedido?.id === item.id ? "Vinculado" : "Vincular"}</button>
          </li>
        ))}
      </ul>}
    </section>
  );
}
