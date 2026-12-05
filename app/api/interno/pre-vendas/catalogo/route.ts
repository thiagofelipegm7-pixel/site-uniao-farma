import { nomeDeExibicao } from "../../../../nome-exibicao";
import { normalizarBusca } from "../../../../nacoes-unidas/produtos/busca";
import { carregarCatalogoNacoes, slugify } from "../../../../nacoes-unidas/produtos/catalogo";
import { eanDoSlug } from "../../../../pedido-extras";
import { buscarNoCatalogo } from "../../../../pedido-edicao";

export const dynamic = "force-dynamic";

type Indexado = { slug: string; nome: string; precoCentavos: number; ean: string | null; busca: string };
let indice: Indexado[] | null = null;

function indexar(): Indexado[] {
  if (indice) return indice;
  indice = carregarCatalogoNacoes().itens.map((item) => {
    const slug = slugify(item.nome);
    const nome = nomeDeExibicao(item.nome);
    const ean = eanDoSlug(slug);
    return {
      slug,
      nome,
      precoCentavos: Math.round(item.preco * 100),
      ean,
      busca: normalizarBusca(`${nome} ${item.nome} ${item.lab} ${ean ?? ""}`),
    };
  });
  return indice;
}

/** Busca no catálogo do site para a equipe incluir um item num pedido (protegida pelo login da equipe no middleware). Preço do catálogo, sem destaque. */
export async function GET(request: Request) {
  const termo = (new URL(request.url).searchParams.get("q") || "").slice(0, 80);
  const achados = buscarNoCatalogo(indexar(), termo, normalizarBusca).map(({ slug, nome, precoCentavos, ean }) => ({
    slug,
    nome,
    precoCentavos,
    ...(ean ? { ean } : {}),
  }));
  return Response.json({ ok: true, itens: achados }, { headers: { "cache-control": "no-store" } });
}
