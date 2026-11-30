import { normalizarTelefone } from "./reserva/lembrete-recompra";

export type FormaCobranca = "pago" | "maquininha" | "dinheiro" | "pix_entrega";
export type StatusLote = "em_rota" | "concluido" | "cancelado";

export type Motoboy = {
  id: string;
  nome: string;
  telefone: string;
  placa: string;
  ativo: boolean;
  criadoEm: string;
};

export type ParadaLote = {
  preVendaId?: string;
  codigo: string;
  cliente: string;
  endereco: string;
  bairro: string;
  formaCobranca: FormaCobranca;
  valorCobrarCentavos: number;
  trocoParaCentavos: number;
  entregue: boolean;
};

/** Converte um pedido pronto da fila de separação em uma parada pré-preenchida de lote. */
export function paradaDePreVendaPronta(
  pv: { id: string; codigo: string; totalCentavos: number },
  bairroPadrao: string,
): ParadaLote {
  return {
    preVendaId: pv.id,
    codigo: pv.codigo,
    cliente: "",
    endereco: "",
    bairro: bairroPadrao.trim(),
    formaCobranca: "maquininha",
    valorCobrarCentavos: Math.max(0, Math.round(pv.totalCentavos)),
    trocoParaCentavos: 0,
    entregue: false,
  };
}

export type LoteMotoboy = {
  id: string;
  motoboyId: string;
  motoboyNome: string;
  bairroGrupo: string;
  status: StatusLote;
  saidaEm: string;
  retornoEm: string | null;
  paradas: ParadaLote[];
  acertado: boolean;
  observacaoAcerto: string;
};

export type ResumoAcerto = {
  totalParadas: number;
  entregues: number;
  pendentes: number;
  cobrarDinheiroCentavos: number;
  cobrarMaquininhaCentavos: number;
  cobrarPixCentavos: number;
  levarTrocoCentavos: number;
  precisaMaquininha: boolean;
};

const ORIGEM_LOJA = "Rua Inglaterra, 162, Nações Unidas, Sabará - MG";

function dinheiro(centavos: number): string {
  return (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Calcula os totais de cobrança, troco e necessidade de maquininha de um lote. */
export function resumoAcertoLote(paradas: readonly ParadaLote[]): ResumoAcerto {
  let entregues = 0;
  let cobrarDinheiroCentavos = 0;
  let cobrarMaquininhaCentavos = 0;
  let cobrarPixCentavos = 0;
  let levarTrocoCentavos = 0;

  for (const p of paradas) {
    if (p.entregue) entregues += 1;
    const valor = Math.max(0, Math.round(p.valorCobrarCentavos));
    if (p.formaCobranca === "dinheiro") {
      cobrarDinheiroCentavos += valor;
      const trocoPara = Math.max(0, Math.round(p.trocoParaCentavos));
      if (trocoPara > valor) levarTrocoCentavos += trocoPara - valor;
    } else if (p.formaCobranca === "maquininha") {
      cobrarMaquininhaCentavos += valor;
    } else if (p.formaCobranca === "pix_entrega") {
      cobrarPixCentavos += valor;
    }
  }

  return {
    totalParadas: paradas.length,
    entregues,
    pendentes: paradas.length - entregues,
    cobrarDinheiroCentavos,
    cobrarMaquininhaCentavos,
    cobrarPixCentavos,
    levarTrocoCentavos,
    precisaMaquininha: cobrarMaquininhaCentavos > 0,
  };
}

/** Agrupa paradas por bairro ordenadas da maior quantidade para a menor. */
export function agruparParadasPorBairro(
  paradas: ReadonlyArray<{ bairro: string }>,
): Array<{ bairro: string; quantidade: number }> {
  const contagem = new Map<string, number>();
  for (const p of paradas) {
    const chave = p.bairro.trim() || "Outros";
    contagem.set(chave, (contagem.get(chave) ?? 0) + 1);
  }
  return [...contagem.entries()]
    .map(([bairro, quantidade]) => ({ bairro, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade || a.bairro.localeCompare(b.bairro, "pt-BR"));
}

/** Monta URL do Google Maps com origem na loja e todas as paradas em sequência. */
export function linkRotaGoogleMaps(paradas: ReadonlyArray<{ endereco: string; bairro: string }>): string {
  const destinos = paradas
    .map((p) => [p.endereco.trim(), p.bairro.trim(), "Sabará - MG"].filter(Boolean).join(", "))
    .filter(Boolean);
  if (!destinos.length) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(ORIGEM_LOJA)}`;
  }
  const destination = destinos[destinos.length - 1];
  const waypoints = destinos.slice(0, -1);
  const params = new URLSearchParams({
    api: "1",
    origin: ORIGEM_LOJA,
    destination,
    travelmode: "driving",
  });
  if (waypoints.length) params.set("waypoints", waypoints.join("|"));
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

const ROTULO_COBRANCA: Record<FormaCobranca, string> = {
  pago: "Já pago",
  maquininha: "Maquininha",
  dinheiro: "Dinheiro",
  pix_entrega: "Pix na entrega",
};

/** Monta mensagem estruturada para enviar a rota do lote ao motoboy no WhatsApp. */
export function mensagemRotaMotoboy(lote: Pick<LoteMotoboy, "motoboyNome" | "bairroGrupo" | "paradas">): string {
  const resumo = resumoAcertoLote(lote.paradas);
  const linhasParadas = lote.paradas.map((p, i) => {
    const cobranca =
      p.formaCobranca === "pago"
        ? "Já pago"
        : `${ROTULO_COBRANCA[p.formaCobranca]} ${dinheiro(p.valorCobrarCentavos)}${
            p.formaCobranca === "dinheiro" && p.trocoParaCentavos > p.valorCobrarCentavos
              ? ` (troco p/ ${dinheiro(p.trocoParaCentavos)})`
              : ""
          }`;
    return `${i + 1}. #${p.codigo || "S/N"} · ${p.cliente || "Cliente"} — ${p.endereco} (${p.bairro}) | ${cobranca}`;
  });
  const alertas: string[] = [];
  if (resumo.precisaMaquininha) alertas.push(`Levar maquininha (${dinheiro(resumo.cobrarMaquininhaCentavos)})`);
  if (resumo.levarTrocoCentavos > 0) alertas.push(`Levar troco: ${dinheiro(resumo.levarTrocoCentavos)}`);
  return [
    `Rota União Farma · ${lote.bairroGrupo} (${lote.paradas.length} paradas)`,
    ...linhasParadas,
    ...(alertas.length ? [`Atenção: ${alertas.join(" | ")}`] : []),
    `Mapa da rota: ${linkRotaGoogleMaps(lote.paradas)}`,
  ].join("\n");
}

/** Gera link wa.me para enviar a rota do lote ao motoboy. */
export function linkWhatsappMotoboy(
  telefone: string | null,
  lote: Pick<LoteMotoboy, "motoboyNome" | "bairroGrupo" | "paradas">,
): string {
  const digitos = telefone ? normalizarTelefone(telefone) : null;
  const texto = encodeURIComponent(mensagemRotaMotoboy(lote));
  return digitos ? `https://wa.me/${digitos}?text=${texto}` : `https://wa.me/?text=${texto}`;
}
