import type { Metadata } from "next";
import PainelSeparacaoFila from "../../components/PainelSeparacaoFila";

export const metadata: Metadata = {
  title: "Separação de pedidos | Área interna",
  robots: { index: false, follow: false },
};

export default function SeparacaoPage() {
  return <PainelSeparacaoFila />;
}
