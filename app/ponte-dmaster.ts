/**
 * Integração cliente com o agente local Ponte DMaster PDV (http://127.0.0.1:47821).
 * Nunca envia dados para servidores externos — comunica exclusivamente com localhost.
 */

export const PONTE_DMASTER_URL_PADRAO = "http://127.0.0.1:47821";

/**
 * Códigos das taxas de entrega no DMaster (por valor em centavos).
 * R$ 1, R$ 2 e R$ 5 usam os códigos internos reais do DMaster; R$ 3 e R$ 4 usam EAN-13 internos (GS1 200).
 */
export const EAN_TAXA_ENTREGA_POR_CENTAVOS: Readonly<Record<number, string>> = {
  100: "022514", // TAXA DE ENTREGA NACOES (R$ 1,00)
  200: "020395", // TAXA DE ENTREGA VILA RICA / ITACOLOMI / GEN. CARNEIRO / VILA SAO JOSE (R$ 2,00)
  300: "2000000003009", // Valparaíso (R$ 3,00)
  400: "2000000004006", // Coqueiros (R$ 4,00)
  500: "027818", // TAXA DE ENTREGA IPE AMARELO (R$ 5,00)
};

/** Retorna o EAN-13 interno cadastrado para a taxa de entrega em centavos, ou null se não houver. */
export function eanTaxaEntrega(taxaCentavos: number | null | undefined): string | null {
  if (!Number.isInteger(taxaCentavos) || !taxaCentavos || taxaCentavos <= 0) return null;
  return EAN_TAXA_ENTREGA_POR_CENTAVOS[taxaCentavos] ?? null;
}

export type ModoQuantidadePonte = "repetir" | "multiplicador_x" | "multiplicador_asterisco";
export type ModoImpressaoPonte = "escpos" | "html";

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
  taxaEntregaIncluida: boolean;
};

export type StatusPonteDMaster = {
  ok: boolean;
  versao?: string;
  autenticado?: boolean;
  ocupado?: boolean;
  filtroJanela?: string;
  modoQuantidade?: ModoQuantidadePonte;
  impressora?: string;
  modoImpressao?: ModoImpressaoPonte;
  bloquearEntrada?: boolean;
  suportaImpressaoSilenciosa?: boolean;
  suportaEscPosRaw?: boolean;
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

/** Prepara os itens de um pedido para envio ao DMaster, pulando itens em falta, separando itens sem EAN e incluindo a taxa de entrega quando aplicável. */
export function prepararItensParaPonte(
  itens: ReadonlyArray<{ nome: string; quantidade: number; ean?: string }>,
  estados?: ReadonlyArray<{ estado?: "pendente" | "separado" | "indisponivel" | "substituido" } | undefined>,
  opcoes?: { modo?: "retirar" | "casa"; taxaEntregaCentavos?: number | null },
): ResultadoPreparoPonte {
  const itensValidos: ItemEnvioPonte[] = [];
  const semEan: Array<{ nome: string; quantidade: number }> = [];
  let ignoradosEmFalta = 0;
  let totalUnidades = 0;
  let taxaEntregaIncluida = false;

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

  if (opcoes?.modo === "casa" && typeof opcoes.taxaEntregaCentavos === "number" && opcoes.taxaEntregaCentavos > 0) {
    const valorFormatado = (opcoes.taxaEntregaCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    const eanTaxa = eanTaxaEntrega(opcoes.taxaEntregaCentavos);
    if (eanTaxa) {
      itensValidos.push({ nome: `Taxa de entrega (${valorFormatado})`, ean: eanTaxa, quantidade: 1 });
      totalUnidades += 1;
      taxaEntregaIncluida = true;
    } else {
      semEan.push({ nome: `Taxa de entrega (${valorFormatado})`, quantidade: 1 });
    }
  }

  return { itensValidos, semEan, ignoradosEmFalta, totalUnidades, taxaEntregaIncluida };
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
