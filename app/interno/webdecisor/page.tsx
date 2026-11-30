import type { Metadata } from "next";
import WebDecisorPainel from "./WebDecisorPainel";

export const metadata: Metadata = {
  title: "WebDecisor",
  robots: { index: false, follow: false },
};

/** Painel interno do WebDecisor: clientes, vendas dos últimos 12 meses e SNGPC. Só a equipe (login em /interno). */
export default function WebDecisorPage() {
  return <WebDecisorPainel />;
}
