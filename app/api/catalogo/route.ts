import { nomeDeExibicao } from "../../nome-exibicao";
import { normalizarBusca } from "../../nacoes-unidas/produtos/busca";
import { carregarCatalogoNacoes, slugify } from "../../nacoes-unidas/produtos/catalogo";
import { fotoDoProduto } from "../../nacoes-unidas/produtos/imagens";

export const dynamic = "force-dynamic";

/** Catálogo enxuto para as sugestões da busca do cabeçalho: nome de exibição, preço do dia e foto. Cache de 5 min. */
export async function GET() {
  const catalogo = carregarCatalogoNacoes();
  const itens = (catalogo?.itens ?? []).map((item) => {
    const nome = nomeDeExibicao(item.nome);
    return {
      nome,
      slug: slugify(item.nome),
      precoCentavos: Math.round(item.preco * 100),
      foto: fotoDoProduto(item.nome),
      categoria: item.categoria,
      // O catálogo já omite itens esgotados. Restam só é publicado como faixa curta (1–5),
      // para a automação evitar recomendar algo com poucas unidades.
      ...(typeof item.restam === "number" && item.restam >= 1 && item.restam <= 5 ? { restam: item.restam } : {}),
      busca: normalizarBusca(`${nome} ${item.nome} ${item.lab} ${item.categoria}`),
    };
  });
  return Response.json({ itens }, { headers: { "cache-control": "public, max-age=300" } });
}
