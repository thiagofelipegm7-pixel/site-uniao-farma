import { env } from "cloudflare:workers";
import { NextResponse } from "next/server";

/**
 * Dados internos do WebDecisor (clientes, vendas dos últimos 12 meses, SNGPC).
 * Protegido pelo middleware de /api/interno (login da equipe). O token de leitura fica só no servidor.
 * Cache de 5 minutos na memória do servidor para não baixar o pacote a cada tela aberta.
 */

const WORKER = (process.env.WEBDECISOR_WORKER_URL || "https://dmaster-catalogo.thiagofelipegm7.workers.dev").replace(/\/$/, "");
const CACHE_MS = 5 * 60 * 1000;

type Pacote = {
  loja: string;
  geradoEm: string | null;
  recebidoEm: string;
  clientes: Array<Record<string, unknown>>;
  vendas: Array<Record<string, unknown>>;
  sngpc: Array<Record<string, unknown>>;
  produtos?: Array<Record<string, unknown>>;
  compras?: Array<Record<string, unknown>>;
  fornecedores?: Array<Record<string, unknown>>;
  vendedores?: Array<Record<string, unknown>>;
  lojas?: Array<Record<string, unknown>>;
};

const globalCache = globalThis as unknown as { __ufWdInterno?: { savedAt: number; pacote: Pacote } };

/** Mesmo padrão das rotas internas do catálogo: binding do Worker ou variável de ambiente. */
function segredo(nome: string): string {
  try {
    const v = (env as unknown as Record<string, string | undefined>)[nome];
    if (v) return v.trim();
  } catch {
    // sem binding
  }
  return process.env[nome]?.trim() || "";
}

async function lerPacote(): Promise<{ pacote: Pacote } | { erro: string; status: number }> {
  const cache = globalCache.__ufWdInterno;
  if (cache && Date.now() - cache.savedAt < CACHE_MS) return { pacote: cache.pacote };

  const token = segredo("CATALOGO_READ_TOKEN");
  if (!token) return { erro: "CATALOGO_READ_TOKEN não configurado no site", status: 503 };

  try {
    const resposta = await fetch(`${WORKER}/webdecisor/interno?loja=itacolomi`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (resposta.status === 404) return { erro: "Ainda não chegou nenhum envio do PC da loja", status: 404 };
    if (!resposta.ok) return { erro: `Worker respondeu ${resposta.status}`, status: 502 };
    const pacote = (await resposta.json()) as Pacote;
    globalCache.__ufWdInterno = { savedAt: Date.now(), pacote };
    return { pacote };
  } catch {
    return { erro: "Não foi possível falar com o Worker agora", status: 502 };
  }
}

export async function GET() {
  const r = await lerPacote();
  if ("erro" in r) return NextResponse.json({ error: r.erro }, { status: r.status });
  const { pacote } = r;
  const totalVendas = pacote.vendas.reduce((soma, v) => soma + Number(v.ValorLiquido ?? 0), 0);
  return NextResponse.json({
    loja: pacote.loja,
    geradoEm: pacote.geradoEm,
    recebidoEm: pacote.recebidoEm,
    resumo: {
      clientes: pacote.clientes.length,
      clientesAtivos: pacote.clientes.filter((c) => c.Ativo === 1 || c.Ativo === true).length,
      vendas: pacote.vendas.length,
      valorVendas: totalVendas,
      compras: (pacote.compras ?? []).length,
      produtos: (pacote.produtos ?? []).length,
      fornecedores: (pacote.fornecedores ?? []).length,
      vendedores: (pacote.vendedores ?? []).length,
      sngpc: pacote.sngpc.length,
    },
    clientes: pacote.clientes,
    vendas: pacote.vendas.slice(-500).reverse(),
    sngpc: pacote.sngpc,
    produtos: pacote.produtos ?? [],
    compras: (pacote.compras ?? []).slice(-500).reverse(),
    fornecedores: pacote.fornecedores ?? [],
    vendedores: pacote.vendedores ?? [],
    lojas: pacote.lojas ?? [],
  });
}
