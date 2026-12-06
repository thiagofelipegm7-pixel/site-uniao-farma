import qrcode from "qrcode-generator";
import { normalizarTelefone } from "./reserva/lembrete-recompra";
import { unidadeDaRetirada } from "./retirada";

export type NivelSla = "normal" | "atencao" | "atrasado";
export type FiltroEtapaExpedicao = "todas" | "pendente" | "separando" | "aguardando_cliente" | "pronto" | "saida";
export type FiltroModoExpedicao = "todos" | "casa" | "retirar";

export type FormaPagamentoEtiqueta = "" | "ja_pago" | "pix_entrega" | "dinheiro" | "dinheiro_sem_troco" | "maquininha";

/** Rótulos da forma de pagamento impressos na etiqueta. Vazio = nada escolhido: a linha não aparece. */
export const ROTULO_PAGAMENTO: Record<Exclude<FormaPagamentoEtiqueta, "">, string> = {
  ja_pago: "Só Entregar",
  pix_entrega: "Pix na entrega",
  dinheiro: "Dinheiro",
  dinheiro_sem_troco: "Dinheiro (sem troco)",
  maquininha: "Cartão na maquininha",
};

export type OpcoesEtiqueta = {
  maquininha: boolean;
  troco: boolean;
  receita: boolean;
  geladeira: boolean;
  observacao: string;
  pagamento?: FormaPagamentoEtiqueta;
};

export type DadosEtiquetaSacola = {
  codigo: string;
  unidade: string;
  modo: "retirar" | "casa";
  criadoEm: string;
  totalCentavos: number;
  responsavel?: string;
  cliente?: {
    nome?: string | null;
    endereco?: string | null;
    telefone?: string | null;
  };
  itens: Array<{
    nome: string;
    quantidade: number;
    estado?: "pendente" | "separado" | "indisponivel" | "substituido";
    nota?: string;
  }>;
  opcoes: OpcoesEtiqueta;
};

export type AlertasFarmacia = {
  receita: boolean;
  geladeira: boolean;
  itensReceita: string[];
  itensGeladeira: string[];
};

const TERMOS_TERMOLABEIS = /\b(insulina|lantus|toujeo|tresiba|humalog|novorapid|apidra|levemir|basaglar|ozempic|wegovy|saxenda|mounjaro|trulicity|victoza|xalatan|latanoprosta|travatan|vacina|termolabil|geladeira)\b/i;

/** Normaliza nome de produto para comparação (minúsculas, sem acentos, espaços colapsados). */
export function normalizarChaveProduto(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Compara dois códigos de barras (somente dígitos), tolerando zero à esquerda (ex.: EAN-13 vs GTIN-14). */
export function codigosBarrasIguais(a: string | null | undefined, b: string | null | undefined): boolean {
  const limpoA = (a ?? "").replace(/\D/g, "");
  const limpoB = (b ?? "").replace(/\D/g, "");
  if (!limpoA || !limpoB) return false;
  if (limpoA === limpoB) return true;
  if (limpoA.length >= 8 && limpoB.length >= 8) {
    const semZeroA = limpoA.replace(/^0+/, "");
    const semZeroB = limpoB.replace(/^0+/, "");
    return Boolean(semZeroA) && semZeroA === semZeroB;
  }
  return false;
}

/** Verifica se o nome do item indica produto termolábil / cadeia fria. */
export function ehTermolabil(nome: string): boolean {
  return TERMOS_TERMOLABEIS.test(normalizarChaveProduto(nome));
}

/** Detecta automaticamente itens com receita/controlados e termolábeis no pedido. */
export function detectarAlertasFarmacia(
  itens: ReadonlyArray<{ nome: string }>,
  chavesReceita: ReadonlySet<string>,
): AlertasFarmacia {
  const itensReceita: string[] = [];
  const itensGeladeira: string[] = [];
  for (const item of itens) {
    if (chavesReceita.has(normalizarChaveProduto(item.nome))) {
      itensReceita.push(item.nome);
    }
    if (ehTermolabil(item.nome)) {
      itensGeladeira.push(item.nome);
    }
  }
  return {
    receita: itensReceita.length > 0,
    geladeira: itensGeladeira.length > 0,
    itensReceita,
    itensGeladeira,
  };
}

/** Monta mensagem pronta avisando que o pedido saiu para entrega (com link de rastreio se houver). */
export function mensagemSaiuEntrega({
  codigo,
  unidade,
  shareLink,
}: {
  codigo: string;
  unidade: string;
  shareLink?: string | null;
}): string {
  const nomeUnidade = unidadeDaRetirada(unidade).shortName;
  const base = `Olá! Seu pedido #${codigo} da União Farma (${nomeUnidade}) acabou de sair para entrega.`;
  return shareLink?.trim() ? `${base}\nAcompanhe o entregador aqui: ${shareLink.trim()}` : base;
}

/** Gera link do WhatsApp para avisar que o pedido saiu para entrega. */
export function linkSaiuEntrega(
  telefone: string | null,
  dados: { codigo: string; unidade: string; shareLink?: string | null },
): string {
  const msg = encodeURIComponent(mensagemSaiuEntrega(dados));
  const digitos = telefone ? normalizarTelefone(telefone) : null;
  return digitos ? `https://wa.me/${digitos}?text=${msg}` : `https://wa.me/?text=${msg}`;
}

/** Classifica o tempo decorrido do pedido em normal (<30m), atenção (>=30m) ou atrasado (>=45m). */
export function classificarSla(criadoEm: string, agoraMs: number): { minutos: number; nivel: NivelSla } {
  const inicio = Date.parse(criadoEm);
  if (!Number.isFinite(inicio) || !Number.isFinite(agoraMs)) {
    return { minutos: 0, nivel: "normal" };
  }
  const minutos = Math.max(0, Math.floor((agoraMs - inicio) / 60_000));
  const nivel: NivelSla = minutos >= 45 ? "atrasado" : minutos >= 30 ? "atencao" : "normal";
  return { minutos, nivel };
}

/** Monta a mensagem padrão avisando que o pedido de retirada está pronto no balcão. */
export function mensagemRetiradaPronta({ codigo, unidade }: { codigo: string; unidade: string }): string {
  const nomeUnidade = unidadeDaRetirada(unidade).shortName;
  return `Olá! Seu pedido #${codigo} da União Farma (${nomeUnidade}) já está separado e pronto para retirada no balcão.`;
}

/** Gera link do WhatsApp para avisar o cliente que o pedido de retirada está pronto. */
export function linkRetiradaPronta(telefone: string | null, dados: { codigo: string; unidade: string }): string {
  const msg = encodeURIComponent(mensagemRetiradaPronta(dados));
  const digitos = telefone ? normalizarTelefone(telefone) : null;
  return digitos ? `https://wa.me/${digitos}?text=${msg}` : `https://wa.me/?text=${msg}`;
}

/** Gera link direto para o WhatsApp do cliente, ou null se não houver telefone válido. */
export function linkWhatsappCliente(telefone: string | null | undefined): string | null {
  const digitos = telefone ? normalizarTelefone(telefone) : null;
  return digitos ? `https://wa.me/${digitos}` : null;
}

/** Gera link do WhatsApp com mensagem pronta avisando item em falta e pedindo confirmação de troca. */
export function linkItemEmFalta(
  telefone: string | null | undefined,
  dados: { codigo: string; unidade: string; itemNome: string; nomeCliente?: string | null },
): string {
  const nomeUnidade = unidadeDaRetirada(dados.unidade).shortName;
  const saudacao = dados.nomeCliente?.trim() ? `Olá, ${dados.nomeCliente.trim()}!` : "Olá!";
  const texto = `${saudacao} No seu pedido #${dados.codigo} da União Farma (${nomeUnidade}), o item "${dados.itemNome}" acabou no momento. Posso sugerir um substituto ou retirar este item do pedido?`;
  const msg = encodeURIComponent(texto);
  const digitos = telefone ? normalizarTelefone(telefone) : null;
  return digitos ? `https://wa.me/${digitos}?text=${msg}` : `https://wa.me/?text=${msg}`;
}

/** Deduz opções padrão da etiqueta 80mm a partir do pagamento, troco e alertas do pedido. */
export function opcoesEtiquetaDoPedido(dados: {
  modo: "retirar" | "casa";
  pagamento?: string | null;
  trocoCentavos?: number | null;
  receita?: boolean;
  geladeira?: boolean;
}): OpcoesEtiqueta {
  const pg = dados.pagamento ?? "";
  let pagamento: FormaPagamentoEtiqueta = "";
  let maquininha = false;
  if (/\bpix\b/i.test(pg)) {
    pagamento = dados.modo === "casa" ? "ja_pago" : "pix_entrega";
  } else if (/cart[aã]o|d[eé]bito|cr[eé]dito/i.test(pg)) {
    pagamento = "maquininha";
    maquininha = true;
  } else if (/dinheiro/i.test(pg)) {
    pagamento = /sem troco/i.test(pg) || dados.trocoCentavos === 0 ? "dinheiro_sem_troco" : "dinheiro";
  }
  const troco = Boolean(dados.trocoCentavos && dados.trocoCentavos > 0);
  const observacao = troco && dados.trocoCentavos ? `Levar troco: ${formatarReais(dados.trocoCentavos)}` : "";
  return {
    maquininha,
    troco,
    receita: Boolean(dados.receita),
    geladeira: Boolean(dados.geladeira),
    observacao,
    pagamento,
  };
}

/** Calcula a próxima etapa válida para `/api/interno/logistica` conforme os itens separados. */
export function proximaEtapaSeparacao(
  etapaAtual: string,
  itens: ReadonlyArray<{ estado: "pendente" | "separado" | "indisponivel" | "substituido" }>,
  marcarProntoQuandoCompleto: boolean,
): "pendente" | "separando" | "pronto" {
  if (itens.every((item) => item.estado === "pendente")) return "pendente";
  const completo = itens.every((item) => item.estado === "separado" || item.estado === "substituido");
  if (completo && marcarProntoQuandoCompleto && etapaAtual !== "aguardando_cliente") return "pronto";
  return "separando";
}

export const ORDEM_SETORES_PRATELEIRA = [
  "Geladeira / Termolábil",
  "Medicamentos",
  "Perfumaria e Higiene",
  "Infantil e Gestante",
  "Bem Estar e Suplementos",
  "Outros",
] as const;

export type SetorPrateleira = (typeof ORDEM_SETORES_PRATELEIRA)[number];

/** Classifica um produto no setor da loja para otimizar a rota nos corredores. */
export function setorDePrateleira(nome: string, categoria?: string): SetorPrateleira {
  if (ehTermolabil(nome)) return "Geladeira / Termolábil";
  const cat = (categoria ?? "").trim().toLowerCase();
  if (cat === "medicamentos") return "Medicamentos";
  if (cat === "infantil e gestante") return "Infantil e Gestante";
  if (cat === "dermocosméticos" || cat === "beleza" || cat === "perfumes" || cat === "cuidado diário") return "Perfumaria e Higiene";
  if (cat === "bem estar") return "Bem Estar e Suplementos";
  return "Outros";
}

export type ItemPrateleira = {
  chave: string;
  nome: string;
  ean?: string;
  foto?: string;
  setor: SetorPrateleira;
  quantidadeTotal: number;
  pedidos: Array<{ id: string; codigo: string; indice: number; quantidade: number }>;
};

/** Agrupa produtos ainda não separados de vários pedidos em uma única lista consolidada, ordenada por setor e volume. */
export function agruparItensPrateleira<
  T extends {
    id: string;
    codigo: string;
    itens: ReadonlyArray<{ nome: string; quantidade: number; ean?: string; foto?: string; categoria?: string }>;
    logistica: { itens: ReadonlyArray<{ estado: string }> };
  },
>(pedidos: readonly T[]): ItemPrateleira[] {
  const mapa = new Map<string, ItemPrateleira>();
  for (const pedido of pedidos) {
    pedido.itens.forEach((item, indice) => {
      const estado = pedido.logistica.itens[indice]?.estado;
      if (estado === "separado" || estado === "substituido" || estado === "indisponivel") return;
      const eanLimpo = item.ean?.replace(/\D/g, "") ?? "";
      const chave = eanLimpo ? `ean:${eanLimpo}` : `nome:${normalizarChaveProduto(item.nome)}`;
      const setor = setorDePrateleira(item.nome, item.categoria);
      const existente = mapa.get(chave);
      if (existente) {
        existente.quantidadeTotal += item.quantidade;
        if (!existente.foto && item.foto) existente.foto = item.foto;
        if (!existente.ean && item.ean) existente.ean = item.ean;
        if (existente.setor === "Outros" && setor !== "Outros") existente.setor = setor;
        existente.pedidos.push({ id: pedido.id, codigo: pedido.codigo, indice, quantidade: item.quantidade });
      } else {
        mapa.set(chave, {
          chave,
          nome: item.nome,
          ...(item.ean ? { ean: item.ean } : {}),
          ...(item.foto ? { foto: item.foto } : {}),
          setor,
          quantidadeTotal: item.quantidade,
          pedidos: [{ id: pedido.id, codigo: pedido.codigo, indice, quantidade: item.quantidade }],
        });
      }
    });
  }
  const rank = (s: SetorPrateleira) => ORDEM_SETORES_PRATELEIRA.indexOf(s);
  return [...mapa.values()].sort(
    (a, b) => rank(a.setor) - rank(b.setor) || b.quantidadeTotal - a.quantidadeTotal || a.nome.localeCompare(b.nome, "pt-BR"),
  );
}

/** Filtra a fila de expedição por etapa, modo (entrega/retirada) e termo de busca (código, produto, EAN ou cliente). */
export function filtrarFilaExpedicao<
  T extends {
    codigo: string;
    modo: "retirar" | "casa";
    itens: Array<{ nome: string; ean?: string }>;
    logistica: { etapa: string };
    cliente?: { nome?: string | null; telefone?: string | null; endereco?: string | null };
  },
>(
  pedidos: readonly T[],
  filtros: { etapa: FiltroEtapaExpedicao; modo: FiltroModoExpedicao; busca: string },
): T[] {
  const termo = filtros.busca.trim().toLocaleLowerCase("pt-BR");
  const termoDigitos = termo.replace(/\D/g, "");
  return pedidos.filter((p) => {
    if (filtros.etapa === "saida") {
      if (p.logistica.etapa !== "em_entrega" && p.logistica.etapa !== "aguardando_retirada") return false;
    } else if (filtros.etapa !== "todas") {
      if (p.logistica.etapa !== filtros.etapa) return false;
    }

    if (filtros.modo !== "todos" && p.modo !== filtros.modo) {
      return false;
    }

    if (termo) {
      const bateCodigo = p.codigo.toLocaleLowerCase("pt-BR").includes(termo);
      const bateItem = p.itens.some(
        (item) =>
          item.nome.toLocaleLowerCase("pt-BR").includes(termo) ||
          Boolean(item.ean && (item.ean.toLowerCase().includes(termo) || (termoDigitos.length >= 4 && item.ean.includes(termoDigitos)))),
      );
      const bateNome = Boolean(p.cliente?.nome && p.cliente.nome.toLocaleLowerCase("pt-BR").includes(termo));
      const bateEndereco = Boolean(p.cliente?.endereco && p.cliente.endereco.toLocaleLowerCase("pt-BR").includes(termo));
      const telefoneDigitos = (p.cliente?.telefone ?? "").replace(/\D/g, "");
      const bateTelefone = Boolean(
        (p.cliente?.telefone && p.cliente.telefone.toLocaleLowerCase("pt-BR").includes(termo)) ||
        (termoDigitos.length >= 4 && telefoneDigitos.includes(termoDigitos)),
      );
      if (!bateCodigo && !bateItem && !bateNome && !bateEndereco && !bateTelefone) return false;
    }

    return true;
  });
}

/** Escapa caracteres especiais para evitar HTML inválido ou injeção na etiqueta impressa. */
export function escaparHtml(texto: string): string {
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatarReais(centavos: number): string {
  const valor = Number.isFinite(centavos) ? centavos / 100 : 0;
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function formatarDataHoraSp(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(dt);
}

/** Gera um QR Code SVG preto-e-branco nítido para impressão térmica 80mm. */
function gerarQrSvgMapa(endereco: string): string {
  try {
    const destino = `${endereco}, Sabará - MG`;
    const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destino)}`;
    const qr = qrcode(0, "M");
    qr.addData(url);
    qr.make();
    const svg = qr.createSvgTag({ cellSize: 3, margin: 1, scalable: true });
    return `<section class="mapa-qr"><div class="mapa-qr-svg">${svg}</div><div class="mapa-qr-texto"><strong>Rota no Google Maps</strong><span>Aponte a câmera para abrir o endereço</span></div></section>`;
  } catch {
    return "";
  }
}

/** Gera HTML pronto para impressão térmica (80mm) ou A4 da etiqueta de sacola. */
export function gerarHtmlEtiquetaSacola(dados: DadosEtiquetaSacola): string {
  const nomeUnidade = unidadeDaRetirada(dados.unidade).shortName;
  const modoRotulo = dados.modo === "casa" ? "ENTREGA" : "RETIRADA NO BALCÃO";
  const dataHora = formatarDataHoraSp(dados.criadoEm);
  const responsavel = dados.responsavel?.trim() ?? "";

  const flagsMarcadas: string[] = [];
  if (dados.opcoes.maquininha) flagsMarcadas.push("MAQUININHA");
  if (dados.opcoes.troco) flagsMarcadas.push("TROCO");
  if (dados.opcoes.receita) flagsMarcadas.push("RECOLHER RECEITA");
  if (dados.opcoes.geladeira) flagsMarcadas.push("GELADEIRA / TERMOLÁBIL");

  const blocoFlags = flagsMarcadas.length
    ? `<section class="flags">${flagsMarcadas.map((f) => `<span class="flag ativa">■ ${escaparHtml(f)}</span>`).join("")}</section>`
    : "";

  const obs = dados.opcoes.observacao.trim().slice(0, 160);
  const clienteNome = dados.cliente?.nome?.trim() ?? "";
  const clienteEndereco = dados.cliente?.endereco?.trim() ?? "";
  const clienteTelefone = dados.cliente?.telefone?.trim() ?? "";
  const blocoQrMapa = dados.modo === "casa" && clienteEndereco.length >= 4 ? gerarQrSvgMapa(clienteEndereco) : "";
  const blocoCliente =
    clienteNome || clienteEndereco || clienteTelefone
      ? `<section class="cliente">${clienteNome ? `<div><strong>${escaparHtml(clienteNome)}</strong></div>` : ""}${clienteTelefone ? `<div>${escaparHtml(clienteTelefone)}</div>` : ""}${clienteEndereco ? `<div>${escaparHtml(clienteEndereco)}</div>` : ""}</section>`
      : "";
  const linhasItens = dados.itens
    .map((item) => {
      const nota = item.nota?.trim() ? ` (${escaparHtml(item.nota.trim())})` : "";
      const tag =
        item.estado === "substituido"
          ? `<div class="nota">[SUBSTITUÍDO${nota}]</div>`
          : item.estado === "indisponivel"
          ? `<div class="nota">[EM FALTA${nota}]</div>`
          : "";
      return `<li><span class="qtd">${item.quantidade}×</span> <span class="nome">${escaparHtml(item.nome)}</span>${tag}</li>`;
    })
    .join("");

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Etiqueta #${escaparHtml(dados.codigo)} · União Farma</title>
  <style>
    @page { size: 80mm auto; margin: 4mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0 auto;
      padding: 6px 4px;
      max-width: 74mm;
      font-family: "Segoe UI", Arial, sans-serif;
      color: #000;
      background: #fff;
      font-size: 12px;
      line-height: 1.35;
    }
    .topo { border-bottom: 2px solid #000; padding-bottom: 6px; margin-bottom: 8px; }
    .marca { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; }
    .unidade { font-size: 11px; margin-top: 2px; }
    .destaque { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; margin: 8px 0; }
    .codigo { font-size: 22px; font-weight: 900; letter-spacing: 0.02em; }
    .modo { font-size: 11px; font-weight: 800; border: 1.5px solid #000; padding: 2px 6px; border-radius: 4px; }
    .itens { list-style: none; padding: 6px 0; margin: 6px 0; border-top: 1px dashed #000; border-bottom: 1px dashed #000; }
    .itens li { margin: 4px 0; }
    .qtd { font-weight: 800; }
    .nota { font-size: 10px; font-weight: 700; margin-left: 14px; }
    .resumo { display: flex; justify-content: space-between; font-size: 13px; font-weight: 800; margin: 6px 0; }
    .resp { font-size: 11px; margin-bottom: 6px; }
    .cliente { margin: 6px 0; padding: 5px; border: 1px solid #000; font-size: 11px; line-height: 1.35; word-break: break-word; }
    .flags { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 8px; padding-top: 6px; border-top: 1px solid #000; }
    .flag { font-size: 10px; font-weight: 700; border: 1px solid #000; padding: 2px 5px; border-radius: 3px; }
    .flag.ativa { background: #000; color: #fff; }
    .obs { margin-top: 8px; padding: 5px; border: 1px solid #000; font-size: 11px; word-break: break-word; }
    .mapa-qr { display: flex; align-items: center; gap: 8px; margin-top: 10px; padding-top: 8px; border-top: 1px dashed #000; }
    .mapa-qr-svg { width: 22mm; height: 22mm; flex: none; }
    .mapa-qr-svg svg { width: 100%; height: 100%; display: block; }
    .mapa-qr-texto { display: grid; gap: 2px; font-size: 10px; line-height: 1.25; }
    @media print { body { padding: 0; } }
  </style>
</head>
<body>
  <header class="topo">
    <div class="marca">UNIÃO FARMA · SABARÁ</div>
    <div class="unidade">${escaparHtml(nomeUnidade)} · ${escaparHtml(dataHora)}</div>
  </header>
  <section class="destaque">
    <span class="codigo">#${escaparHtml(dados.codigo)}</span>
    <span class="modo">${modoRotulo}</span>
  </section>
  ${blocoCliente}
  <ul class="itens">${linhasItens}</ul>
  <div class="resumo">
    <span>TOTAL</span>
    <span>${escaparHtml(formatarReais(dados.totalCentavos))}</span>
  </div>
  ${responsavel ? `<div class="resp">Separado por: <strong>${escaparHtml(responsavel)}</strong></div>` : ""}
  ${dados.opcoes.pagamento ? `<div class="resp"><strong>Pagamento:</strong> ${escaparHtml(ROTULO_PAGAMENTO[dados.opcoes.pagamento])}</div>` : ""}
  ${blocoFlags}
  ${obs ? `<div class="obs"><strong>Obs.:</strong> ${escaparHtml(obs)}</div>` : ""}
  ${blocoQrMapa}
</body>
</html>`;
}
