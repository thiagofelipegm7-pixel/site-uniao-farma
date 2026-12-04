/**
 * Formatação e leitura de respostas do WebDecisor. Funções puras, sem dependência de React,
 * para que os testes rodem no Node.
 */

/**
 * Data no formato AAAA-MM-DD (ou com hora depois). Usa só a parte da data, sem passar por Date:
 * "2026-11-01" em `new Date` vira 31/10 no Brasil (UTC-3), o que deslocava o início dos períodos.
 */
export function dataBR(valor: unknown): string {
  if (typeof valor !== "string") return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(valor);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
}

/** Momento exato (ISO com fuso), mostrado no fuso local do navegador. */
export function dataHoraBR(valor: unknown): string {
  if (typeof valor !== "string" || !valor) return "—";
  const d = new Date(valor);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("pt-BR");
}

/**
 * Lê a resposta como JSON. Quando a sessão expirou o servidor manda uma página de login (HTML),
 * e a mensagem genérica de JSON inválido confundia a equipe. Aqui sai uma mensagem em português.
 */
export async function lerJson<T>(resposta: Response): Promise<T> {
  let corpo: unknown = null;
  try {
    corpo = await resposta.json();
  } catch {
    const html = (resposta.headers.get("content-type") ?? "").includes("text/html");
    if (resposta.status === 401 || resposta.redirected || html) throw new Error("Sua sessão expirou. Entre de novo para continuar.");
    throw new Error(`Erro ${resposta.status} ao carregar os dados.`);
  }
  if (!resposta.ok) {
    const erro = (corpo as { error?: unknown } | null)?.error;
    throw new Error(typeof erro === "string" && erro ? erro : `Erro ${resposta.status}`);
  }
  return corpo as T;
}
