import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { carregarProdutoRascunho, carregarProdutosRascunho } from "../../disponibilidade";
import RascunhoProduto from "../../RascunhoProduto";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export function generateStaticParams() {
  return carregarProdutosRascunho().map((produto) => ({ slug: produto.slug }));
}

export default async function RascunhoProdutoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const produto = carregarProdutoRascunho(slug);
  if (!produto) notFound();
  return (
    <main className="rascunho-pagina">
      <p className="rascunho-voltar">
        <a href="/rascunho/tres-lojas">Voltar à lista</a>
      </p>
      <RascunhoProduto produto={produto} />
    </main>
  );
}
