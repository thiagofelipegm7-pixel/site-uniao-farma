import type { Metadata } from "next";
import { carregarCatalogoNacoes } from "../nacoes-unidas/produtos/catalogo";
import { filtrarLeveMaisNaoMedicamentos, montarKitsNaoMedicamentos } from "../kits-nao-medicamentos";
import { listarPromocoesQuantidade } from "../promocao-quantidade";
import KitsCliente from "./KitsCliente";
import "./kits.css";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kits e Leve Mais (Não Medicamentos) | União Farma Sabará",
  description:
    "Combos de higiene, cuidado infantil e beleza com preço publicado item a item e regras leve mais exclusivas para não medicamentos.",
};

export default async function KitsPage() {
  const catalogo = carregarCatalogoNacoes()?.itens ?? [];
  const kits = montarKitsNaoMedicamentos(catalogo);
  const promocoes = await listarPromocoesQuantidade().catch(() => []);
  const leveMais = filtrarLeveMaisNaoMedicamentos(promocoes, catalogo);

  return <KitsCliente kits={kits} leveMais={leveMais} />;
}
