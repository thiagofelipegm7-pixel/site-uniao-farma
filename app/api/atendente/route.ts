import { env } from "cloudflare:workers";
import { registrarUsoIA } from "../../ia-uso";
import { segredo } from "../../estoque-fonte";
import { chamarGemini, esquemaParaGemini, MODELO_GEMINI_TEXTO, modeloEscolhido } from "../../gemini-nucleo";
import { conteudoDaRespostaIA, criarLimitador, MODELO_IA } from "../../busca-ia-nucleo";
import {
  ESQUEMA_CLASSIFICACAO,
  lerMensagens,
  limparClassificacaoIA,
  montarEntradaClassificacao,
  PROMPT_SISTEMA_ATENDENTE,
  responderAtendente,
  ultimaFalaDoUsuario,
  type RespostaAtendente,
} from "../../atendente-nucleo";
import { sugerirComplementos, temasDaResposta } from "../../atendente-extras";
import { registrarTemasAtendente } from "../../atendente-temas-uso";

export const dynamic = "force-dynamic";

/** Tempo máximo esperando o modelo. Passou disso, segue a resposta determinística. */
const TEMPO_LIMITE_MS = 3500;
const TEMPO_GEMINI_MS = 1800;
/** Cada visitante: 12 pedidos por minuto. Todo o site: 300 por hora por instância. */
const limitePorVisitante = criarLimitador(12, 60_000);
const limiteGeral = criarLimitador(300, 3_600_000);

type Ia = { run(modelo: string, entrada: Record<string, unknown>): Promise<unknown> };

function comExtras(corpo: RespostaAtendente, fala: string, origem: "texto" | "foto" = "texto"): RespostaAtendente {
  const produtos = corpo.produtos.map((p) => ({
    ...p,
    complementos: p.disponivel ? sugerirComplementos(p.slug, 2) : [],
  }));
  registrarTemasAtendente(temasDaResposta({ ...corpo, produtos }, fala, origem));
  return { ...corpo, produtos };
}

function responder(corpo: RespostaAtendente, extra: Record<string, string> = {}, fala = "") {
  const saida = comExtras(corpo, fala);
  registrarUsoIA("atendente", extra["x-atendente"]);
  return Response.json(saida, { headers: { "cache-control": "no-store", ...extra } });
}

/**
 * Atendente do site. Travas da Anvisa rodam no servidor antes do modelo.
 * Sem binding e sem chave, ainda responde com o catálogo, horários e o recado do farmacêutico.
 */
export async function POST(request: Request) {
  let bruto: unknown = null;
  try {
    bruto = await request.json();
  } catch {
    return Response.json({ erro: "pedido_invalido" }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  const mensagens = lerMensagens((bruto as { mensagens?: unknown })?.mensagens);
  if (!mensagens) {
    return Response.json({ erro: "pedido_invalido" }, { status: 400, headers: { "cache-control": "no-store" } });
  }

  const base = responderAtendente({ mensagens });
  const fala = ultimaFalaDoUsuario(mensagens);
  const visitante = request.headers.get("cf-connecting-ip") ?? "anonimo";
  if (!limitePorVisitante(visitante) || !limiteGeral("geral")) {
    return responder(base, { "x-atendente": "limite" }, fala);
  }

  const ia = (env as { AI?: Ia }).AI;
  const chaveGemini = segredo("GEMINI_API_KEY");
  // Sem IA: a resposta determinística já cobre Anvisa, catálogo, horários e entrega.
  if (!ia && !chaveGemini) return responder(base, { "x-atendente": "sem-binding" }, fala);
  // Pedido de saúde ou menção a medicamento: não passa pelo modelo.
  if (base.intencao === "farmacia") return responder(base, { "x-atendente": "farmacia" }, fala);
  // Intenção já clara (horário, produto encontrado, etc.): não gasta o modelo.
  if (base.intencao !== "outro") return responder(base, { "x-atendente": "regras" }, fala);
  try {
    let falhou = false;
    let temporizador: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<null>((resolve) => {
      temporizador = setTimeout(() => resolve(null), TEMPO_LIMITE_MS);
    });
    const viaCloudflare = () =>
      ia
        ? ia
            .run(MODELO_IA, {
              messages: [
                { role: "system", content: PROMPT_SISTEMA_ATENDENTE },
                { role: "user", content: montarEntradaClassificacao(fala) },
              ],
              max_tokens: 80,
              temperature: 0,
              response_format: ESQUEMA_CLASSIFICACAO,
            })
            .catch(() => {
              falhou = true;
              return null;
            })
        : Promise.resolve(null);
    const chamada: Promise<unknown> = chaveGemini
      ? chamarGemini({
          modelo: modeloEscolhido(segredo("GEMINI_MODELO"), MODELO_GEMINI_TEXTO),
          chave: chaveGemini,
          sistema: PROMPT_SISTEMA_ATENDENTE,
          texto: montarEntradaClassificacao(fala),
          maxTokens: 80,
          ms: TEMPO_GEMINI_MS,
          esquema: esquemaParaGemini(ESQUEMA_CLASSIFICACAO),
        }).then((r) => r ?? viaCloudflare())
      : viaCloudflare();
    const resultado = await Promise.race([chamada, limite]);
    if (temporizador) clearTimeout(temporizador);
    if (resultado === null) return responder(base, { "x-atendente": falhou ? "erro-ia" : "tempo" }, fala);

    const classe = limparClassificacaoIA(conteudoDaRespostaIA(resultado), fala);
    if (!classe) return responder(base, { "x-atendente": "invalida" }, fala);
    const refinada = responderAtendente({
      mensagens,
      intencao: classe.intencao,
      busca: classe.busca,
      lojaId: classe.loja,
    });
    return responder(refinada, { "x-atendente": "ia" }, fala);
  } catch {
    return responder(base, { "x-atendente": "erro" }, fala);
  }
}
