import { NextResponse, type NextRequest } from "next/server";
import { STAFF_COOKIE, papelStaff, usuarioDaSessaoStaff } from "../../../../staff-auth";
import { clientesComPadrao, lerDadosDaAba, normalizar, permissoes, produtosComCodigos, semCampos, type Linha } from "../dados";

/**
 * Lista paginada de uma seção do WebDecisor. Busca, filtro, ordenação e paginação acontecem no servidor.
 * Parâmetros: aba, q (busca), situacao (todos|ativos|inativos), de/ate (AAAA-MM-DD, vendas e compras),
 * ordem (coluna), sentido (asc|desc), pagina (a partir de 1), tamanho (até 200; 5000 para exportar).
 */

const ABAS = ["clientes", "vendas", "compras", "produtos", "fornecedores", "vendedores", "lojas"] as const;
type Aba = (typeof ABAS)[number];
const CAMPOS_CUSTO = ["ValorCusto", "CMV", "CustoUnitario", "CustoMedio"];
const CAMPOS_PESSOAIS = ["CPFMascarado", "DataNascimento", "Sexo", "Endereco", "Telefone", "Email"];

export async function GET(request: NextRequest) {
  const usuario = await usuarioDaSessaoStaff(request.cookies.get(STAFF_COOKIE)?.value);
  if (!usuario) return NextResponse.json({ error: "sessão expirada" }, { status: 401 });
  const pode = permissoes(papelStaff(usuario));

  const params = request.nextUrl.searchParams;
  const aba = params.get("aba") as Aba | null;
  if (!aba || !ABAS.includes(aba)) return NextResponse.json({ error: "seção inválida" }, { status: 400 });

  const r = await lerDadosDaAba(aba);
  if ("erro" in r) return NextResponse.json({ error: r.erro }, { status: r.status });
  const { pacote } = r;

  // Dados da seção, já com o corte por papel.
  let base: Linha[];
  switch (aba) {
    case "clientes": base = semCampos(clientesComPadrao(pacote), pode.dadosPessoais ? [] : CAMPOS_PESSOAIS); break;
    case "vendas": base = semCampos(pacote.vendas, pode.custo ? [] : CAMPOS_CUSTO); break;
    case "compras": base = pode.compras ? semCampos(pacote.compras ?? [], pode.custo ? [] : CAMPOS_CUSTO) : []; break;
    case "produtos": base = semCampos(produtosComCodigos(pacote), pode.custo ? [] : CAMPOS_CUSTO); break;
    case "fornecedores": base = pode.compras ? (pacote.fornecedores ?? []) : []; break;
    case "vendedores": base = pode.funcionarios ? semCampos(pacote.vendedores ?? [], pode.dadosPessoais ? [] : ["CPFMascarado", "Email"]) : []; break;
    case "lojas": base = pacote.lojas ?? []; break;
  }

  // Situação (ativo/inativo).
  const situacao = params.get("situacao") ?? "todos";
  let lista = base;
  if (situacao !== "todos") {
    lista = lista.filter((l) => {
      const ativo = l.Ativo === 1 || l.Ativo === true;
      return situacao === "ativos" ? ativo : !ativo;
    });
  }

  // Período (vendas e compras), pela data no formato AAAA-MM-DD.
  const de = params.get("de") ?? "";
  const ate = params.get("ate") ?? "";
  if ((de || ate) && (aba === "vendas" || aba === "compras")) {
    lista = lista.filter((l) => {
      const dia = typeof l.Data === "string" ? l.Data.slice(0, 10) : "";
      return (!de || dia >= de) && (!ate || dia <= ate);
    });
  }

  // Busca em todas as colunas, sem acento e sem diferença de maiúsculas.
  const q = normalizar(params.get("q") ?? "").trim();
  if (q.length >= 2) {
    lista = lista.filter((l) => Object.values(l).some((v) => v !== null && v !== undefined && normalizar(v).includes(q)));
  }

  // Ordenação. Sem coluna escolhida, vendas e compras ficam da mais recente para a mais antiga.
  const colunaPadrao = aba === "vendas" || aba === "compras" ? "Data" : undefined;
  const ordem = params.get("ordem") ?? colunaPadrao;
  const sentido = params.get("sentido") === "asc" ? 1 : params.get("sentido") === "desc" ? -1 : (colunaPadrao ? -1 : 1);
  if (ordem) {
    lista = [...lista].sort((a, b) => {
      const va = a[ordem]; const vb = b[ordem];
      if (va === vb) return 0;
      if (va === null || va === undefined) return 1;
      if (vb === null || vb === undefined) return -1;
      if (typeof va === "number" && typeof vb === "number") return (va - vb) * sentido;
      return String(va).localeCompare(String(vb), "pt-BR", { numeric: true }) * sentido;
    });
  }

  // Paginação.
  const tamanho = Math.min(Math.max(Number(params.get("tamanho") ?? 50) || 50, 1), 5000);
  const total = base.length;
  const filtrado = lista.length;
  const paginas = Math.max(1, Math.ceil(filtrado / tamanho));
  const pagina = Math.min(Math.max(Number(params.get("pagina") ?? 1) || 1, 1), paginas);
  const linhas = lista.slice((pagina - 1) * tamanho, pagina * tamanho);

  return NextResponse.json({ total, filtrado, pagina, paginas, tamanho, linhas });
}
