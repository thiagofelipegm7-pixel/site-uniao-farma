import type { Metadata } from "next";
import BombomPageClient from "./BombomPageClient";
import { unitFromLojaParam } from "./loja-campanha";

export const metadata: Metadata = {
  title: { absolute: "Obrigado por comprar com a União Farma" },
  description:
    "Página do cartão entregue com um bombom. Entre no WhatsApp da loja para receber as ofertas da União Farma em Sabará.",
  robots: { index: false, follow: false },
};

export default async function BombomPage({
  searchParams,
}: {
  searchParams: Promise<{ loja?: string | string[] }>;
}) {
  const params = await searchParams;
  const unit = unitFromLojaParam(params.loja);
  return <BombomPageClient unit={unit} />;
}
