import { carregarProdutosRascunho } from "./disponibilidade";
import RascunhoVitrine from "./RascunhoVitrine";

export default function RascunhoTresLojasPage() {
  const produtos = carregarProdutosRascunho();
  return (
    <main className="rascunho-pagina">
      <h1>Como o site ficaria com as 3 lojas</h1>
      <p className="rascunho-lead">
        Escolha a loja ou o bairro. O site lembra a sua escolha neste aparelho e mostra a disponibilidade de cada
        produto. O pedido vai para o WhatsApp da loja escolhida.
      </p>
      <RascunhoVitrine produtos={produtos} />
    </main>
  );
}
