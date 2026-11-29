import { acharPorSlug, carregarCatalogoCompleto, slugify, type CatalogoItem } from "../../nacoes-unidas/produtos/catalogo";
import { fotoDoProduto } from "../../nacoes-unidas/produtos/imagens";
import {
  ESTOQUE_EXEMPLO,
  ESTOQUE_EXEMPLO_AVISO,
  ROTULO_LOJA,
  SLUGS_RASCUNHO,
  type LojaRascunho,
  type StatusExemplo,
} from "./estoque-exemplo";

export type StatusLoja = StatusExemplo | "esgotado";

export type ProdutoRascunho = {
  slug: string;
  nome: string;
  lab: string;
  preco: number;
  foto: string | null;
  categoria: string;
  nacoesEsgotado: boolean;
};

export function carregarProdutosRascunho(): ProdutoRascunho[] {
  const catalogo = carregarCatalogoCompleto();
  const lista: ProdutoRascunho[] = [];
  for (const slug of SLUGS_RASCUNHO) {
    const item = acharPorSlug(catalogo.itens, slug);
    if (!item) continue;
    lista.push(produtoDeItem(item, slug));
  }
  return lista;
}

export function carregarProdutoRascunho(slug: string): ProdutoRascunho | null {
  const catalogo = carregarCatalogoCompleto();
  const item = acharPorSlug(catalogo.itens, slug);
  if (!item) return null;
  return produtoDeItem(item, slugify(item.nome));
}

function produtoDeItem(item: CatalogoItem, slug: string): ProdutoRascunho {
  return {
    slug,
    nome: item.nome,
    lab: item.lab,
    preco: item.preco,
    foto: fotoDoProduto(item.nome),
    categoria: item.categoria,
    nacoesEsgotado: item.esgotado === true,
  };
}

export function statusNaLoja(produto: ProdutoRascunho, loja: LojaRascunho): StatusLoja {
  if (loja === "nacoes") return produto.nacoesEsgotado ? "esgotado" : "disponivel";
  return ESTOQUE_EXEMPLO[loja][produto.slug] ?? "consultar";
}

export function ehExemplo(loja: LojaRascunho): boolean {
  return loja !== "nacoes";
}

export function rotuloStatus(status: StatusLoja, loja: LojaRascunho): string {
  const nome = ROTULO_LOJA[loja];
  if (status === "disponivel") return `Disponível na ${nome}`;
  if (status === "consultar") return `Consultar na ${nome}`;
  if (status === "esgotado") return `Esgotado na ${nome}`;
  return `Indisponível na ${nome}`;
}

export function lojaSugerida(produto: ProdutoRascunho, escolhida: LojaRascunho): LojaRascunho | null {
  const atual = statusNaLoja(produto, escolhida);
  if (atual === "disponivel") return null;
  const ordem: LojaRascunho[] = ["nacoes", "fatima", "itacolomi"];
  for (const loja of ordem) {
    if (loja === escolhida) continue;
    if (statusNaLoja(produto, loja) === "disponivel") return loja;
  }
  return null;
}

export { ESTOQUE_EXEMPLO_AVISO };
