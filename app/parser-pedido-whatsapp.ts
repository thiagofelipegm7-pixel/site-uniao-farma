/**
 * Extrai automaticamente produtos, endereço, bairro, telefone, forma de pagamento e troco
 * de uma mensagem colada do WhatsApp para agilizar o modal "+ Novo pedido".
 */
import type { FORMAS_PAGAMENTO_CLIENTE } from "./cliente-pedido";

export type FormaPagamentoCliente = (typeof FORMAS_PAGAMENTO_CLIENTE)[number];

export type ItemCandidatoWhatsapp = {
  termo: string;
  quantidade: number;
};

export type ResultadoParseWhatsapp = {
  nomeCliente: string | null;
  modo: "casa" | "retirar" | null;
  bairro: string | null;
  rua: string | null;
  telefone: string | null;
  pagamento: FormaPagamentoCliente | null;
  trocoTipo: "sem" | "para" | null;
  trocoParaTexto: string | null;
  comReceita: boolean;
  itens: ItemCandidatoWhatsapp[];
};

const BAIRROS_OFICIAIS: ReadonlyArray<{ oficial: string; normalizado: string }> = [
  { oficial: "Nações Unidas", normalizado: "nacoes unidas" },
  { oficial: "Itacolomi", normalizado: "itacolomi" },
  { oficial: "Vila Rica", normalizado: "vila rica" },
  { oficial: "General Carneiro", normalizado: "general carneiro" },
  { oficial: "Vila São José", normalizado: "vila sao jose" },
  { oficial: "Valparaíso", normalizado: "valparaiso" },
  { oficial: "Coqueiros", normalizado: "coqueiros" },
  { oficial: "Ipê Amarelo", normalizado: "ipe amarelo" },
];

function semAcento(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

export function interpretarMensagemWhatsapp(textoBruto: string): ResultadoParseWhatsapp {
  const texto = textoBruto.replace(/\r\n/g, "\n").trim();
  const norm = semAcento(texto);

  // 0. Nome do cliente explícito (ex.: "Cliente: Maria Silva" enviado pela extensão WhatsApp)
  let nomeCliente: string | null = null;
  const matchNome = texto.match(/^(?:cliente|nome)\s*:\s*([^\n]{2,60})$/im);
  if (matchNome?.[1]) {
    const candidato = matchNome[1].trim();
    if (candidato.replace(/\D/g, "").length < 8) {
      nomeCliente = candidato;
    }
  }

  // 1. Modo (retirada vs entrega)
  let modo: "casa" | "retirar" | null = null;
  if (/\b(retirar|retirada|buscar na loja|pegar na loja|balcao)\b/.test(norm)) {
    modo = "retirar";
  }

  // 2. Bairro oficial
  let bairro: string | null = null;
  for (const b of BAIRROS_OFICIAIS) {
    if (norm.includes(b.normalizado)) {
      bairro = b.oficial;
      if (!modo) modo = "casa";
      break;
    }
  }

  // 3. Endereço (Rua / Av / Alameda / Travessa / Beco / Praça)
  let rua: string | null = null;
  const matchRua = texto.match(
    /\b((?:rua|r\.|avenida|av\.?|alameda|travessa|tv\.?|beco|praca|praça)\s+[^\n;]+?)(?=\s*(?:[-,]\s*(?:na[cç][oõ]es|itacolomi|vila rica|general carneiro|vila s[aã]o jos[eé]|valpara[ií]so|coqueiros|ip[eê] amarelo)|\b(?:pix|dinheiro|cart[aã]o|d[eé]bito|cr[eé]dito|troco|sem troco|tel|zap|whats)|\n|$))/i,
  );
  if (matchRua?.[1]) {
    rua = matchRua[1].replace(/[,\-.\s]+$/, "").trim();
    if (!modo) modo = "casa";
  }

  // 4. Telefone
  let telefone: string | null = null;
  const matchTel = texto.match(/(?:\+?55\s*)?(?:\(?0?\d{2}\)?\s*)?9?\d{4}[-\s]?\d{4}\b/);
  if (matchTel?.[0]) {
    const digitos = matchTel[0].replace(/\D/g, "");
    if (digitos.length >= 10 && digitos.length <= 13) telefone = matchTel[0].trim();
  }

  // 5. Forma de pagamento e troco
  let pagamento: FormaPagamentoCliente | null = null;
  let trocoTipo: "sem" | "para" | null = null;
  let trocoParaTexto: string | null = null;

  if (/\bpix\b/.test(norm)) {
    pagamento = "Pix";
  } else if (/\bdebito\b/.test(norm)) {
    pagamento = "Cartão de débito";
  } else if (/\b(credito|cartao)\b/.test(norm)) {
    pagamento = "Cartão de crédito";
  } else if (/\b(dinheiro|troco|especie)\b/.test(norm)) {
    pagamento = "Dinheiro";
  }

  if (/\b(sem troco|nao preciso de troco|dinheiro exato|trocado)\b/.test(norm)) {
    pagamento = pagamento ?? "Dinheiro";
    trocoTipo = "sem";
  } else {
    const matchTroco = norm.match(/(?:troco\s*(?:para|pra|p\/)?|nota\s+de)\s*(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)/);
    if (matchTroco?.[1]) {
      pagamento = pagamento ?? "Dinheiro";
      trocoTipo = "para";
      trocoParaTexto = matchTroco[1].replace(".", ",");
    }
  }

  // 6. Receita
  const comReceita = /\b(receita|controlado|antibiotico)\b/.test(norm);

  // 7. Produtos candidatos (por linha ou separados por vírgula / " e ")
  const itens: ItemCandidatoWhatsapp[] = [];
  const partes = texto
    .split(/\n|;|,|\be\b/i)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const parte of partes) {
    const pNorm = semAcento(parte);
    // Pula trechos que são claramente endereço, bairro, pagamento ou telefone
    if (/^(?:cliente|nome)\s*:/.test(pNorm)) continue;
    if (/^(?:rua|r\.|avenida|av\.?|alameda|travessa|beco|praca)\b/.test(pNorm)) continue;
    if (/^(?:pix|dinheiro|cartao|debito|credito|sem troco|troco|retirar|retirada|entrega|tel|whats|zap|obrigad|oi\b|ola\b|bom dia|boa tarde|boa noite)/.test(pNorm)) continue;
    if (BAIRROS_OFICIAIS.some((b) => pNorm === b.normalizado)) continue;

    // Remove saudações no começo da frase (ex.: "Oi manda 2 dipirona 1g")
    const limpa = parte
      .replace(/^(?:oi|ol[aá]|bom dia|boa tarde|boa noite|por favor|quero|queria|manda|me manda|me v[eê]|preciso de|gostaria de|pode mandar|envia|enviar)\b[\s,:-]*/gi, "")
      .replace(/^(?:oi|ol[aá]|por favor|quero|queria|manda|me manda|me v[eê]|preciso de)\b[\s,:-]*/gi, "")
      .replace(/\b(?:na|no|para|pra)\s+(?:rua|r\.|av\.?|avenida)\b.*$/i, "")
      .trim();

    const mQtd = limpa.match(/^(\d{1,2})\s*(?:x|×|un|unid|cx|caixa|caixas|frasco|frascos|pct|pacote)?\s+(.{2,60})$/i);
    if (mQtd) {
      const qtd = Math.max(1, Math.min(20, Number.parseInt(mQtd[1], 10) || 1));
      const termo = mQtd[2].replace(/[.,;!?]+$/, "").trim();
      if (termo.length >= 2 && !/^(?:reais|r\$)/i.test(termo)) {
        itens.push({ termo, quantidade: qtd });
      }
    }
  }

  return {
    nomeCliente,
    modo,
    bairro,
    rua,
    telefone,
    pagamento,
    trocoTipo,
    trocoParaTexto,
    comReceita,
    itens: itens.slice(0, 15),
  };
}
