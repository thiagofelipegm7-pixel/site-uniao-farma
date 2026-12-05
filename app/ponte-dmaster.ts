/**
 * Integração cliente com o agente local Ponte DMaster PDV (http://127.0.0.1:47821).
 * Nunca envia dados para servidores externos — comunica exclusivamente com localhost.
 */

export const PONTE_DMASTER_URL_PADRAO = "http://127.0.0.1:47821";

export type ModoQuantidadePonte = "repetir" | "multiplicador_x" | "multiplicador_asterisco";

export type ItemEnvioPonte = {
  nome: string;
  ean: string;
  quantidade: number;
};

export type ResultadoPreparoPonte = {
  itensValidos: ItemEnvioPonte[];
  semEan: Array<{ nome: string; quantidade: number }>;
  ignoradosEmFalta: number;
  totalUnidades: number;
};

export type StatusPonteDMaster = {
  ok: boolean;
  versao?: string;
  autenticado?: boolean;
  ocupado?: boolean;
  filtroJanela?: string;
  modoQuantidade?: ModoQuantidadePonte;
  atrasoEntreItensMs?: number;
  janelaEncontrada?: boolean;
  tituloJanela?: string | null;
  processoJanela?: string | null;
};

export type JanelaAbertaPonte = {
  pid: number;
  processo: string;
  titulo: string;
  handle: number;
};

export type RespostaLancamentoPonte = {
  ok: boolean;
  erro?: string;
  codigoPedido?: string;
  lancados?: number;
  unidadesLancadas?: number;
  tituloJanela?: string | null;
  filtroJanela?: string;
};

/** Prepara os itens de um pedido para envio ao DMaster, pulando itens em falta e separando itens sem EAN. */
export function prepararItensParaPonte(
  itens: ReadonlyArray<{ nome: string; quantidade: number; ean?: string }>,
  estados?: ReadonlyArray<{ estado?: "pendente" | "separado" | "indisponivel" | "substituido" } | undefined>,
): ResultadoPreparoPonte {
  const itensValidos: ItemEnvioPonte[] = [];
  const semEan: Array<{ nome: string; quantidade: number }> = [];
  let ignoradosEmFalta = 0;
  let totalUnidades = 0;

  itens.forEach((item, i) => {
    const estado = estados?.[i]?.estado;
    if (estado === "indisponivel") {
      ignoradosEmFalta += 1;
      return;
    }
    const quantidade = Number.isInteger(item.quantidade) && item.quantidade > 0 ? item.quantidade : 1;
    const eanLimpo = (item.ean ?? "").replace(/\D/g, "");
    if (eanLimpo.length < 8) {
      semEan.push({ nome: item.nome, quantidade });
      return;
    }
    itensValidos.push({ nome: item.nome, ean: eanLimpo, quantidade });
    totalUnidades += quantidade;
  });

  return { itensValidos, semEan, ignoradosEmFalta, totalUnidades };
}

/** Traduz códigos de erro retornados pela ponte local em mensagens claras para o operador. */
export function mensagemErroPonte(erro?: string, filtroJanela?: string): string {
  switch (erro) {
    case "chave_invalida":
      return "Chave da ponte inválida. Confira a chave exibida na janela da Ponte DMaster em Ajustes.";
    case "janela_nao_encontrada":
      return `Janela do DMaster ("${filtroJanela || "DMaster"}") não está aberta. Abra a tela de venda do DMaster e tente novamente.`;
    case "nao_focou_janela":
      return "Não foi possível focar a janela do DMaster. Se o DMaster roda como Administrador, execute a Ponte DMaster também como Administrador.";
    case "ponte_ocupada":
      return "A ponte já está lançando outro pedido. Aguarde alguns segundos.";
    case "cancelado_esc":
      return "Lançamento interrompido pelo operador (ESC pressionado). Confira os itens já lançados no DMaster.";
    case "foco_perdido":
      return "Lançamento interrompido por segurança: a janela do DMaster perdeu o foco.";
    case "sem_itens":
      return "Nenhum item com código de barras disponível para enviar ao DMaster.";
    default:
      return "Não foi possível conectar na Ponte DMaster. Verifique se Iniciar-Ponte-DMaster.bat está aberto neste computador.";
  }
}
