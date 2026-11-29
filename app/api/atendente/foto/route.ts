import { env } from "cloudflare:workers";
import { registrarUsoIA } from "../../../ia-uso";
import { segredo } from "../../../estoque-fonte";
import { chamarGemini, MODELO_GEMINI_VISAO, modeloEscolhido } from "../../../gemini-nucleo";
import { criarLimitador, conteudoDaRespostaIA } from "../../../busca-ia-nucleo";
import { ehPdf, MODELO_VISAO, MODELO_VISAO_RESERVA, paraDataUrl, TAMANHO_MAX_IMAGEM, tipoDaImagem } from "../../../receita-ia-nucleo";
import {
  limparIdentificacaoFoto,
  PROMPT_FOTO_ATENDENTE,
  responderFotoAtendente,
  type RespostaAtendente,
} from "../../../atendente-nucleo";
import { sugerirComplementos, temasDaResposta } from "../../../atendente-extras";
import { registrarTemasAtendente } from "../../../atendente-temas-uso";

export const dynamic = "force-dynamic";

/** Mesmos modelos da leitura de receita, já configurados e disponíveis no plano atual. */
const TEMPO_GEMINI_MS = 10_000;
const TEMPO_PRINCIPAL_CF_MS = 13_000;
const TEMPO_RESERVA_MS = 12_000;
/** Cada visitante: 6 fotos a cada 10 minutos. Todo o site: 80 por hora por instância. */
const limitePorVisitante = criarLimitador(6, 600_000);
const limiteGeral = criarLimitador(80, 3_600_000);

type Ia = { run(modelo: string, entrada: Record<string, unknown>): Promise<unknown> };

const VAZIA: RespostaAtendente = responderFotoAtendente({ tipo: "indefinido", nome: "" });

function comExtras(corpo: RespostaAtendente): RespostaAtendente {
  const produtos = corpo.produtos.map((p) => ({
    ...p,
    complementos: p.disponivel ? sugerirComplementos(p.slug, 2) : [],
  }));
  registrarTemasAtendente(temasDaResposta({ ...corpo, produtos }, "", "foto"));
  return { ...corpo, produtos };
}

function responder(corpo: RespostaAtendente, status: number, estado: string) {
  const saida = comExtras(corpo);
  registrarUsoIA("atendente", estado);
  return Response.json(saida, { status, headers: { "cache-control": "no-store", "x-atendente": estado } });
}

async function lerComLimite(ia: Ia, modelo: string, imagem: string, extra: Record<string, unknown>, ms: number): Promise<unknown> {
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<null>((resolve) => {
    temporizador = setTimeout(() => resolve(null), ms);
  });
  const chamada = ia
    .run(modelo, {
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: PROMPT_FOTO_ATENDENTE },
            { type: "image_url", image_url: { url: imagem } },
          ],
        },
      ],
      max_completion_tokens: 120,
      temperature: 0,
      response_format: { type: "json_object" },
      ...extra,
    })
    .catch(() => null);
  const resultado = await Promise.race([chamada, limite]);
  if (temporizador) clearTimeout(temporizador);
  return resultado;
}

/**
 * Identifica a embalagem na foto e casa com o catálogo do site.
 * A foto vive só na memória deste pedido: não é gravada, não vai para cache e não entra em log.
 * Remédio, receita ou controlado devolvem o recado fixo do farmacêutico, sem lista de produtos.
 */
export async function POST(request: Request) {
  const origem = request.headers.get("origin");
  if (origem) {
    try {
      if (new URL(origem).host !== new URL(request.url).host) {
        return Response.json({ erro: "origem" }, { status: 403, headers: { "cache-control": "no-store" } });
      }
    } catch {
      return Response.json({ erro: "origem" }, { status: 403, headers: { "cache-control": "no-store" } });
    }
  }

  const declarado = Number(request.headers.get("content-length") ?? "0");
  if (declarado > TAMANHO_MAX_IMAGEM) return Response.json({ erro: "grande" }, { status: 413, headers: { "cache-control": "no-store" } });

  const ia = (env as { AI?: Ia }).AI;
  const chaveGemini = segredo("GEMINI_API_KEY");
  if (!ia && !chaveGemini) return responder(VAZIA, 503, "sem-binding");

  const visitante = request.headers.get("cf-connecting-ip") ?? "anonimo";
  if (!limitePorVisitante(visitante) || !limiteGeral("geral")) return responder(VAZIA, 429, "limite");

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await request.arrayBuffer());
  } catch {
    return Response.json({ erro: "imagem" }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  if (bytes.length === 0) return Response.json({ erro: "imagem" }, { status: 400, headers: { "cache-control": "no-store" } });
  if (bytes.length > TAMANHO_MAX_IMAGEM) return Response.json({ erro: "grande" }, { status: 413, headers: { "cache-control": "no-store" } });
  if (ehPdf(bytes)) return Response.json({ erro: "tipo" }, { status: 415, headers: { "cache-control": "no-store" } });
  const tipo = tipoDaImagem(bytes);
  if (!tipo) return Response.json({ erro: "tipo" }, { status: 415, headers: { "cache-control": "no-store" } });

  try {
    const imagem = paraDataUrl(bytes, tipo);
    let estado = "foto";
    let limpa = null as ReturnType<typeof limparIdentificacaoFoto>;
    if (chaveGemini) {
      const g = await chamarGemini({
        modelo: modeloEscolhido(segredo("GEMINI_MODELO_VISAO"), MODELO_GEMINI_VISAO),
        chave: chaveGemini,
        texto: PROMPT_FOTO_ATENDENTE,
        imagem: { tipo, base64: imagem.slice(imagem.indexOf(",") + 1) },
        maxTokens: 120,
        ms: TEMPO_GEMINI_MS,
      });
      limpa = g === null ? null : limparIdentificacaoFoto(conteudoDaRespostaIA(g));
      if (limpa) estado = "foto-gemini";
    }
    if (!limpa && ia) {
      const resultado = await lerComLimite(ia, MODELO_VISAO, imagem, { chat_template_kwargs: { enable_thinking: false } }, TEMPO_PRINCIPAL_CF_MS);
      limpa = resultado === null ? null : limparIdentificacaoFoto(conteudoDaRespostaIA(resultado));
      if (limpa) estado = "foto-cf";
    }
    if (!limpa && ia) {
      const resultado = await lerComLimite(ia, MODELO_VISAO_RESERVA, imagem, {}, TEMPO_RESERVA_MS);
      limpa = resultado === null ? null : limparIdentificacaoFoto(conteudoDaRespostaIA(resultado));
      if (limpa) estado = "foto-reserva";
    }
    if (!limpa) return responder(VAZIA, 200, "foto-falha");
    const corpo = responderFotoAtendente(limpa);
    const final = corpo.intencao === "farmacia" ? `${estado}-farmacia` : estado;
    return responder(corpo, 200, final);
  } catch {
    return responder(VAZIA, 200, "foto-erro");
  }
}
