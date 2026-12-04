import { env } from "cloudflare:workers";
import type { PapelStaff } from "../../../staff-auth";

/**
 * Leitura e regras do WebDecisor compartilhadas pelas rotas internas.
 * O corte por papel acontece no servidor: o navegador nunca recebe o que o papel não pode ver.
 */

export const WORKER = (process.env.WEBDECISOR_WORKER_URL || "https://dmaster-catalogo.thiagofelipegm7.workers.dev").replace(/\/$/, "");
const CACHE_MS = 5 * 60 * 1000;

export type Linha = Record<string, unknown>;
export type Pacote = {
  loja: string;
  geradoEm: string | null;
  recebidoEm: string;
  clientes: Linha[];
  vendas: Linha[];
  sngpc: Linha[];
  produtos?: Linha[];
  compras?: Linha[];
  fornecedores?: Linha[];
  vendedores?: Linha[];
  lojas?: Linha[];
  codigos?: Linha[];
};

/** Mesmo padrão das rotas internas do catálogo: binding do Worker ou variável de ambiente. */
export function segredo(nome: string): string {
  try {
    const v = (env as unknown as Record<string, string | undefined>)[nome];
    if (v) return v.trim();
  } catch {
    // sem binding
  }
  return process.env[nome]?.trim() || "";
}

/** Grupos de dados que cada aba da lista precisa. Só esses são baixados do Worker. */
export const GRUPOS_DA_ABA: Record<"clientes" | "vendas" | "compras" | "produtos" | "fornecedores" | "vendedores" | "lojas", string[]> = {
  clientes: ["clientes"],
  vendas: ["vendas"],
  compras: ["compras"],
  produtos: ["produtos", "codigos"],
  fornecedores: ["fornecedores"],
  vendedores: ["vendedores"],
  lojas: ["lojas"],
};

const globalGrupos = globalThis as unknown as { __ufWdGrupos?: Record<string, { savedAt: number; linhas: Linha[] }> };

/** Lê um grupo do envio (um arquivo do Worker por grupo), com cache de 5 minutos. */
export async function lerGrupo(grupo: string): Promise<{ linhas: Linha[] } | { erro: string; status: number }> {
  const cache = (globalGrupos.__ufWdGrupos ??= {});
  const guardado = cache[grupo];
  if (guardado && Date.now() - guardado.savedAt < CACHE_MS) return { linhas: guardado.linhas };

  const token = segredo("CATALOGO_READ_TOKEN");
  if (!token) return { erro: "CATALOGO_READ_TOKEN não configurado no site", status: 503 };

  try {
    const resposta = await fetch(`${WORKER}/webdecisor/interno?loja=itacolomi&grupo=${encodeURIComponent(grupo)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (resposta.status === 404) return { erro: "Ainda não chegou nenhum envio do PC da loja", status: 404 };
    if (!resposta.ok) return { erro: `Worker respondeu ${resposta.status}`, status: 502 };
    const linhas = (await resposta.json()) as Linha[];
    cache[grupo] = { savedAt: Date.now(), linhas };
    return { linhas };
  } catch {
    return { erro: "Não foi possível falar com o Worker agora", status: 502 };
  }
}

/** Monta o pacote parcial com só os grupos que a aba usa. */
export async function lerDadosDaAba(aba: keyof typeof GRUPOS_DA_ABA): Promise<{ pacote: Pacote } | { erro: string; status: number }> {
  const grupos = GRUPOS_DA_ABA[aba];
  const lidos = await Promise.all(grupos.map((g) => lerGrupo(g)));
  const falha = lidos.find((l): l is { erro: string; status: number } => "erro" in l);
  if (falha) return falha;
  const pacote: Pacote = { loja: "itacolomi", geradoEm: null, recebidoEm: "", clientes: [], vendas: [], sngpc: [] };
  grupos.forEach((g, i) => {
    const linhas = (lidos[i] as { linhas: Linha[] }).linhas;
    (pacote as unknown as Record<string, Linha[]>)[g] = linhas;
  });
  return { pacote };
}

/** Quem pode ver o quê. Admin vê tudo. Gerente não vê custo, CPF, funcionários nem SNGPC. Atendente vê o necessário para atender. */
export function permissoes(papel: PapelStaff) {
  return {
    custo: papel === "admin",
    dadosPessoais: papel === "admin",
    funcionarios: papel === "admin",
    sngpc: papel === "admin",
    compras: papel !== "atendente",
  };
}

/** Remove de cada linha os campos que o papel não pode ver. */
export function semCampos(linhas: Linha[], campos: string[]): Linha[] {
  if (campos.length === 0) return linhas;
  return linhas.map((l) => {
    const copia = { ...l };
    for (const c of campos) delete copia[c];
    return copia;
  });
}

/** Produtos com todos os códigos de barras (sem principal). Reposição e margem usam o ProdutoID. */
export function produtosComCodigos(pacote: Pacote): Linha[] {
  const porProduto = new Map<string, string[]>();
  for (const c of pacote.codigos ?? []) {
    const id = String(c.ProdutoID);
    porProduto.set(id, [...(porProduto.get(id) ?? []), String(c.Identificador)]);
  }
  return (pacote.produtos ?? []).map((p) => ({ ...p, Codigos: (porProduto.get(String(p.ProdutoID)) ?? []).join(", ") || null }));
}

/** Clientes com o consumidor final (código 0) como cliente padrão. */
export function clientesComPadrao(pacote: Pacote): Linha[] {
  const consumidorFinal = { ClienteID: 0, Nome: "Consumidor final", CPFMascarado: null, Cidade: null, Estado: null, Telefone: null, Email: null, Ativo: 1 };
  return pacote.clientes.some((c) => Number(c.ClienteID) === 0) ? pacote.clientes : [consumidorFinal, ...pacote.clientes];
}

/** Texto para busca: sem acento e em minúsculas, para "joao" encontrar "João". */
export function normalizar(v: unknown): string {
  return String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Resumo já calculado pelo Worker a cada envio (totais, períodos, dashboard). Arquivo pequeno: não baixa o pacote inteiro. */
export type ResumoCalculado = {
  loja: string;
  geradoEm: string | null;
  recebidoEm: string | null;
  calculadoEm: string;
  resumo: { clientes: number; clientesAtivos: number; vendas: number; vendasIdentificadas: number; devolucoes: number; valorVendas: number; compras: number; produtos: number; fornecedores: number; vendedores: number; sngpc: number };
  periodos: Array<Linha & { id: string; nome: string; inicio: string; vendas: number; devolucoes: number; valorLiquido: number; cmv: number; margem: number; quantidade: number }>;
  mensal: Array<Linha & { mes: string; rotulo: string; valor: number; vendas: number; percentualIdentificadas: number; cmv: number; margem: number }>;
  dashboard: { periodos: Record<string, Linha & { id: string; rotulo: string; inicio: string; kpis: Linha; anterior: Linha }> };
};

const globalResumo = globalThis as unknown as { __ufWdResumo?: { savedAt: number; dados: ResumoCalculado } };

export async function lerResumo(): Promise<{ resumo: ResumoCalculado } | { erro: string; status: number }> {
  const cache = globalResumo.__ufWdResumo;
  if (cache && Date.now() - cache.savedAt < CACHE_MS) return { resumo: cache.dados };

  const token = segredo("CATALOGO_READ_TOKEN");
  if (!token) return { erro: "CATALOGO_READ_TOKEN não configurado no site", status: 503 };

  try {
    const resposta = await fetch(`${WORKER}/webdecisor/resumo?loja=itacolomi`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (resposta.status === 404) return { erro: "Os resumos ainda não foram calculados. Rode o envio do PC da loja (webdecisor-interno.ps1 -Enviar).", status: 404 };
    if (!resposta.ok) return { erro: `Worker respondeu ${resposta.status}`, status: 502 };
    const dados = (await resposta.json()) as ResumoCalculado;
    globalResumo.__ufWdResumo = { savedAt: Date.now(), dados };
    return { resumo: dados };
  } catch {
    return { erro: "Não foi possível falar com o Worker agora", status: 502 };
  }
}

/** Remove custo, CMV e margem de linhas quando o papel não pode vê-los. */
export function semCustoNosResumos<T extends Linha>(linhas: T[], podeCusto: boolean): T[] {
  if (podeCusto) return linhas;
  return linhas.map(({ cmv, margem, margemPercentual, ...resto }) => resto as T);
}
