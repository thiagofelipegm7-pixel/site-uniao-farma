import type { Metadata } from "next";
import PainelAtendenteSite from "../../components/PainelAtendenteSite";

export const metadata: Metadata = {
  title: "Atendente do site | Área interna",
  robots: { index: false, follow: false },
};

export default function AtendenteInternoPage() {
  return <PainelAtendenteSite />;
}
