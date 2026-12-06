import type { DadosEtiquetaSacola } from "./expedicao";
import { ROTULO_PAGAMENTO } from "./expedicao";
import { telefoneLegivel, trocoCalculado, valorPagoDoPagamento } from "./cliente-pedido";

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;
const LARGURA_80MM = 42;

const dinheiro = (centavos: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);

/** Remove acentos e caracteres fora do ASCII imprimível para compatibilidade universal em térmicas 80mm. */
export function textoEscPosSeguro(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[–—]/g, "-")
    .replace(/[·•]/g, "-")
    .replace(/[×]/g, "x")
    .replace(/[^\x20-\x7e]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Quebra um texto longo em linhas de até `largura` colunas respeitando espaços. */
export function quebrarLinhasEscPos(texto: string, largura = LARGURA_80MM): string[] {
  const limpo = textoEscPosSeguro(texto);
  if (!limpo) return [];
  const palavras = limpo.split(" ");
  const linhas: string[] = [];
  let atual = "";
  for (const palavra of palavras) {
    if (!atual) {
      if (palavra.length <= largura) {
        atual = palavra;
      } else {
        for (let i = 0; i < palavra.length; i += largura) {
          linhas.push(palavra.slice(i, i + largura));
        }
      }
      continue;
    }
    if (atual.length + 1 + palavra.length <= largura) {
      atual += " " + palavra;
    } else {
      linhas.push(atual);
      atual = palavra.slice(0, largura);
    }
  }
  if (atual) linhas.push(atual);
  return linhas;
}

class ConstrutorEscPos {
  private bytes: number[] = [];

  inicializar() {
    this.bytes.push(ESC, 0x40); // ESC @ reset
    return this;
  }

  alinhar(modo: "esquerda" | "centro" | "direita") {
    const n = modo === "centro" ? 1 : modo === "direita" ? 2 : 0;
    this.bytes.push(ESC, 0x61, n);
    return this;
  }

  negrito(ativo: boolean) {
    this.bytes.push(ESC, 0x45, ativo ? 1 : 0);
    return this;
  }

  invertido(ativo: boolean) {
    this.bytes.push(GS, 0x42, ativo ? 1 : 0);
    return this;
  }

  tamanho(duplaLargura: boolean, duplaAltura: boolean) {
    const n = (duplaLargura ? 0x10 : 0) | (duplaAltura ? 0x01 : 0);
    this.bytes.push(GS, 0x21, n);
    return this;
  }

  linha(texto = "") {
    const seguro = textoEscPosSeguro(texto);
    for (let i = 0; i < seguro.length; i++) {
      this.bytes.push(seguro.charCodeAt(i) & 0x7f);
    }
    this.bytes.push(LF);
    return this;
  }

  linhasQuebradas(texto: string, largura = LARGURA_80MM) {
    for (const l of quebrarLinhasEscPos(texto, largura)) {
      this.linha(l);
    }
    return this;
  }

  separador(char = "-") {
    return this.linha(char.repeat(LARGURA_80MM));
  }

  /** QR Code nativo ESC/POS (Model 2, módulo tamanho 6, correção M). */
  qrCode(conteudo: string, tamanhoModulo = 6) {
    const dados = Array.from(new TextEncoder().encode(conteudo));
    if (dados.length === 0 || dados.length > 700) return this;
    const tam = Math.max(3, Math.min(8, tamanhoModulo));
    // Model 2
    this.bytes.push(GS, 0x28, 0x6b, 4, 0, 0x31, 0x41, 50, 0);
    // Module size
    this.bytes.push(GS, 0x28, 0x6b, 3, 0, 0x31, 0x43, tam);
    // Error correction M (49)
    this.bytes.push(GS, 0x28, 0x6b, 3, 0, 0x31, 0x45, 49);
    // Store data
    const len = dados.length + 3;
    const pL = len & 0xff;
    const pH = (len >> 8) & 0xff;
    this.bytes.push(GS, 0x28, 0x6b, pL, pH, 0x31, 0x50, 0x30, ...dados);
    // Print QR
    this.bytes.push(GS, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30);
    this.bytes.push(LF);
    return this;
  }

  avancarECortar(linhas = 4) {
    this.bytes.push(ESC, 0x64, linhas);
    this.bytes.push(GS, 0x56, 66, 0); // Corte parcial com avanço
    return this;
  }

  paraUint8Array(): Uint8Array {
    return new Uint8Array(this.bytes);
  }
}

export function bytesParaBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

/** Gera payload ESC/POS 80mm completo (com QR Code nativo do Google Maps) para impressão térmica RAW. */
export function gerarEscPosEtiquetaSacola(dados: DadosEtiquetaSacola): Uint8Array {
  const b = new ConstrutorEscPos().inicializar();
  const dataHora = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(dados.criadoEm));

  b.alinhar("centro")
    .negrito(true)
    .linha("UNIAO FARMA SABARA")
    .tamanho(true, true)
    .linha(`#${dados.codigo}`)
    .tamanho(false, false)
    .linha(dados.modo === "casa" ? "ENTREGA EM CASA" : "RETIRADA NA LOJA")
    .negrito(false)
    .linha(dataHora)
    .separador("=");

  const alertas: string[] = [];
  if (dados.opcoes.receita) alertas.push("*** OBRIGATORIO RETER RECEITA ***");
  if (dados.opcoes.geladeira) alertas.push("*** PRODUTO DE GELADEIRA ***");
  if (dados.opcoes.maquininha) alertas.push("*** LEVAR MAQUININHA ***");
  if (dados.opcoes.troco) alertas.push("*** LEVAR TROCO ***");
  if (dados.opcoes.pagamento === "ja_pago") alertas.push("PIX - SO ENTREGAR (NAO COBRAR)");

  if (alertas.length > 0) {
    b.alinhar("centro").negrito(true).invertido(true);
    for (const a of alertas) {
      b.linha(` ${a} `);
    }
    b.invertido(false).negrito(false).separador("-");
  }

  b.alinhar("esquerda");
  if (dados.cliente?.nome) {
    b.negrito(true).linhasQuebradas(`CLIENTE: ${dados.cliente.nome}`).negrito(false);
  }
  if (dados.cliente?.telefone) {
    b.linha(`TEL: ${telefoneLegivel(dados.cliente.telefone)}`);
  }
  if (dados.modo === "casa" && dados.cliente?.endereco) {
    b.negrito(true).linhasQuebradas(`END: ${dados.cliente.endereco}`).negrito(false);
  }

  b.separador("-");
  b.negrito(true).linha("ITENS:").negrito(false);
  for (const item of dados.itens) {
    if (item.estado === "indisponivel") continue;
    b.linhasQuebradas(`${item.quantidade}x ${item.nome}`);
  }

  b.separador("-");
  const rotuloPag = dados.opcoes.pagamento ? ROTULO_PAGAMENTO[dados.opcoes.pagamento] : "";
  if (rotuloPag) {
    b.negrito(true).linhasQuebradas(`PAGAMENTO: ${rotuloPag}`).negrito(false);
  }
  if (dados.opcoes.observacao) {
    b.negrito(true).linhasQuebradas(dados.opcoes.observacao).negrito(false);
  }
  b.alinhar("centro")
    .negrito(true)
    .tamanho(true, false)
    .linha(`TOTAL: ${dinheiro(dados.totalCentavos)}`)
    .tamanho(false, false)
    .negrito(false);

  if (dados.modo === "casa" && dados.cliente?.endereco) {
    const enderecoMaps = dados.cliente.endereco.toLowerCase().includes("sabar")
      ? dados.cliente.endereco
      : `${dados.cliente.endereco}, Sabara - MG`;
    const urlMaps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(enderecoMaps)}`;
    b.separador("-")
      .alinhar("centro")
      .linha("APONTE A CAMERA P/ ROTA (MAPS)")
      .qrCode(urlMaps, 5);
  }

  if (dados.responsavel) {
    b.alinhar("centro").linha(`Sep: ${dados.responsavel}`);
  }
  b.avancarECortar(4);
  return b.paraUint8Array();
}

export type PedidoResumoMotoboy = {
  id: string;
  codigo: string;
  totalCentavos: number;
  taxaEntregaCentavos?: number | null;
  modo: "casa" | "retirar";
  cliente?: {
    nome?: string | null;
    endereco?: string | null;
    pagamento?: string | null;
  };
  alertasFarmacia?: {
    receita?: boolean;
    geladeira?: boolean;
  };
};

export type ResumoLoteMotoboy = {
  quantidade: number;
  totalReceberCentavos: number;
  trocoTotalCentavos: number;
  precisaMaquininha: boolean;
  codigosReceita: string[];
  codigosGeladeira: string[];
  itens: Array<{
    id: string;
    codigo: string;
    clienteNome: string;
    endereco: string;
    totalCentavos: number;
    pagamentoResumo: string;
    trocoCentavos: number;
    receita: boolean;
    geladeira: boolean;
  }>;
};

/** Calcula totais operacionais para saída em lote do motoboy (sacolas, troco somado, maquininha e receitas). */
export function resumirLoteMotoboy(pedidos: ReadonlyArray<PedidoResumoMotoboy>): ResumoLoteMotoboy {
  let totalReceberCentavos = 0;
  let trocoTotalCentavos = 0;
  let precisaMaquininha = false;
  const codigosReceita: string[] = [];
  const codigosGeladeira: string[] = [];
  const itens: ResumoLoteMotoboy["itens"] = [];

  for (const p of pedidos) {
    const total = p.totalCentavos + (p.modo === "casa" ? p.taxaEntregaCentavos ?? 0 : 0);
    totalReceberCentavos += total;
    const pg = p.cliente?.pagamento ?? "";
    const ehCartao = /cart[aã]o|d[eé]bito|cr[eé]dito/i.test(pg);
    const ehPix = /\bpix\b/i.test(pg);
    const troco = trocoCalculado(valorPagoDoPagamento(pg), total);
    const trocoPositivo = troco !== null && troco > 0 ? troco : 0;
    trocoTotalCentavos += trocoPositivo;
    if (ehCartao) precisaMaquininha = true;
    const receita = Boolean(p.alertasFarmacia?.receita);
    const geladeira = Boolean(p.alertasFarmacia?.geladeira);
    if (receita) codigosReceita.push(p.codigo);
    if (geladeira) codigosGeladeira.push(p.codigo);

    let pagamentoResumo = pg || "A combinar";
    if (ehPix) pagamentoResumo = "PIX (só entregar)";
    else if (ehCartao) pagamentoResumo = `Maquininha (${dinheiro(total)})`;
    else if (trocoPositivo > 0) pagamentoResumo = `Dinheiro · Troco ${dinheiro(trocoPositivo)}`;
    else if (/dinheiro/i.test(pg)) pagamentoResumo = `Dinheiro sem troco (${dinheiro(total)})`;

    itens.push({
      id: p.id,
      codigo: p.codigo,
      clienteNome: p.cliente?.nome?.trim() || "Cliente",
      endereco: p.cliente?.endereco?.trim() || "Endereço não informado",
      totalCentavos: total,
      pagamentoResumo,
      trocoCentavos: trocoPositivo,
      receita,
      geladeira,
    });
  }

  return {
    quantidade: pedidos.length,
    totalReceberCentavos,
    trocoTotalCentavos,
    precisaMaquininha,
    codigosReceita,
    codigosGeladeira,
    itens,
  };
}

/** Gera romaneio compacto ESC/POS 80mm para o motoboy levar no bolso. */
export function gerarEscPosRomaneioMotoboy(resumo: ResumoLoteMotoboy, responsavel?: string): Uint8Array {
  const b = new ConstrutorEscPos().inicializar();
  const hora = new Intl.DateTimeFormat("pt-BR", {
    timeStyle: "short",
    dateStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());

  b.alinhar("centro")
    .negrito(true)
    .tamanho(true, false)
    .linha(`SAIDA MOTOBOY (${resumo.quantidade})`)
    .tamanho(false, false)
    .negrito(false)
    .linha(hora)
    .separador("=");

  b.alinhar("esquerda").negrito(true);
  b.linha(`TROCO TOTAL: ${dinheiro(resumo.trocoTotalCentavos)}`);
  b.linha(`MAQUININHA : ${resumo.precisaMaquininha ? "SIM - LEVAR!" : "NAO"}`);
  if (resumo.codigosReceita.length > 0) {
    b.invertido(true).linha(` RETER RECEITA: #${resumo.codigosReceita.join(", #")} `).invertido(false);
  }
  if (resumo.codigosGeladeira.length > 0) {
    b.linha(`GELADEIRA  : #${resumo.codigosGeladeira.join(", #")}`);
  }
  b.negrito(false).separador("-");

  for (const it of resumo.itens) {
    b.negrito(true).linhasQuebradas(`#${it.codigo} - ${it.clienteNome}`).negrito(false);
    b.linhasQuebradas(it.endereco);
    b.linhasQuebradas(`${it.pagamentoResumo}${it.receita ? " [RECEITA]" : ""}`);
    b.separador(".");
  }

  if (responsavel) {
    b.alinhar("centro").linha(`Despachado por: ${responsavel}`);
  }
  b.avancarECortar(4);
  return b.paraUint8Array();
}

/** Gera HTML 80mm do romaneio do motoboy (usado como fallback se ESC/POS RAW não estiver ativo). */
export function gerarHtmlRomaneioMotoboy(resumo: ResumoLoteMotoboy, responsavel?: string): string {
  const esc = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const hora = new Intl.DateTimeFormat("pt-BR", {
    timeStyle: "short",
    dateStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());

  const linhas = resumo.itens
    .map(
      (it) => `<li style="padding:6px 0;border-bottom:1px dashed #000">
        <strong>#${esc(it.codigo)} · ${esc(it.clienteNome)}</strong>
        <div>${esc(it.endereco)}</div>
        <div><strong>${esc(it.pagamentoResumo)}</strong>${it.receita ? " · <strong>[RETER RECEITA]</strong>" : ""}</div>
      </li>`,
    )
    .join("");

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><title>Romaneio Motoboy</title>
  <style>@page{size:80mm auto;margin:3mm}body{font-family:Arial,sans-serif;font-size:12px;max-width:74mm;margin:0 auto;color:#000}h1{font-size:15px;margin:0 0 4px;text-align:center}p{margin:2px 0}.resumo{border:2px solid #000;padding:6px;margin:8px 0;font-weight:700}ul{list-style:none;padding:0;margin:0}</style>
  </head><body>
  <h1>SAÍDA MOTOBOY (${resumo.quantidade} sacola${resumo.quantidade === 1 ? "" : "s"})</h1>
  <p style="text-align:center">${esc(hora)}</p>
  <div class="resumo">
    <p>Troco total: ${esc(dinheiro(resumo.trocoTotalCentavos))}</p>
    <p>Maquininha: ${resumo.precisaMaquininha ? "SIM — LEVAR!" : "Não precisa"}</p>
    ${resumo.codigosReceita.length > 0 ? `<p>RETER RECEITA: #${esc(resumo.codigosReceita.join(", #"))}</p>` : ""}
    ${resumo.codigosGeladeira.length > 0 ? `<p>GELADEIRA: #${esc(resumo.codigosGeladeira.join(", #"))}</p>` : ""}
  </div>
  <ul>${linhas}</ul>
  ${responsavel ? `<p style="text-align:center;margin-top:8px">Despachado por: ${esc(responsavel)}</p>` : ""}
  </body></html>`;
}
