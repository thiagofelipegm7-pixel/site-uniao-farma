import type { Metadata } from "next";
import PainelFotosClient from "./PainelFotosClient";

export const metadata: Metadata = {
  title: "Fotos dos produtos",
  robots: { index: false, follow: false },
};

export default function FotosInternoPage() {
  return <PainelFotosClient />;
}
