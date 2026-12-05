import type { Metadata } from "next";
import { idPedidoVinculado } from "../../pedido-vinculado";
import PainelSeparacaoFila from "../../components/PainelSeparacaoFila";

export const metadata: Metadata = {
  title: "Separação de pedidos | Área interna",
  robots: { index: false, follow: false },
};

export default async function SeparacaoPage({ searchParams }: { searchParams: Promise<{ pedido?: string | string[] }> }) {
  const { pedido } = await searchParams;
  const pedidoId = idPedidoVinculado(pedido);
  return <PainelSeparacaoFila pedidoId={pedidoId} linkInvalido={pedido !== undefined && !pedidoId} />;
}
