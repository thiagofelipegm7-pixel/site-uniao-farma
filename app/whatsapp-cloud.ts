import { SITE_URL, UNITS, type Unit } from "./site-config";

const GRAPH_VERSION = "v25.0";
const DIALOG_API_URL = "https://waba-v2.360dialog.io";

export type InboundWhatsAppMessage = {
  id: string;
  type: string;
  unitId: Unit["id"] | "unknown";
  phoneNumberId?: string;
};

type MensagemWebhook = {
  id?: string;
  type?: string;
  from?: string;
  from_user_id?: string;
  to?: string;
  to_user_id?: string;
  timestamp?: string;
  text?: { body?: string };
  button?: { text?: string };
  interactive?: { button_reply?: { title?: string }; list_reply?: { title?: string } };
};

type WhatsAppChangeValue = {
  metadata?: {
    display_phone_number?: string;
    phone_number_id?: string;
  };
  contacts?: Array<{ wa_id?: string; user_id?: string; profile?: { name?: string; username?: string } }>;
  messages?: MensagemWebhook[];
  message_echoes?: MensagemWebhook[];
  history?: Array<{ threads?: Array<{ id?: string; messages?: MensagemWebhook[] }> }>;
  state_sync?: Array<{
    type?: string;
    action?: string;
    contact?: { full_name?: string; first_name?: string; phone_number?: string };
    metadata?: { timestamp?: string };
  }>;
  statuses?: Array<{ id?: string; status?: string }>;
};

export type ContatoCoexistencia = {
  unidade: Unit["id"];
  telefone: string;
  nome: string;
};

function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

function envPhoneId(unitId: Unit["id"]) {
  if (unitId === "fatima") return process.env.WHATSAPP_PHONE_ID_FATIMA?.trim();
  if (unitId === "nacoes") return process.env.WHATSAPP_PHONE_ID_NACOES?.trim();
  return process.env.WHATSAPP_PHONE_ID_ITACOLOMI?.trim();
}

export function resolveUnitFromWhatsApp(meta: {
  displayPhone?: string;
  phoneNumberId?: string;
}): Unit["id"] | "unknown" {
  const phoneId = meta.phoneNumberId?.trim();
  if (phoneId) {
    const byEnv = UNITS.find((unit) => envPhoneId(unit.id) === phoneId);
    if (byEnv) return byEnv.id;
  }

  const incoming = digitsOnly(meta.displayPhone || "");
  if (incoming) {
    const byDigits = UNITS.find((unit) => digitsOnly(unit.whatsappDigits) === incoming || digitsOnly(unit.whatsappDigits).endsWith(incoming));
    if (byDigits) return byDigits.id;
  }

  return "unknown";
}

function* whatsappChanges(payload: unknown) {
  if (!payload || typeof payload !== "object") return;
  const root = payload as {
    object?: string;
    entry?: Array<{ changes?: Array<{ field?: string; value?: WhatsAppChangeValue }> }>;
    event?: string;
    data?: WhatsAppChangeValue & { metadata?: WhatsAppChangeValue["metadata"] };
  };
  if (root.object && root.object !== "whatsapp_business_account") return;
  if (Array.isArray(root.entry)) {
    for (const entry of root.entry) {
      for (const change of Array.isArray(entry?.changes) ? entry.changes : []) {
        if (change?.value) yield { field: change.field, value: change.value };
      }
    }
    return;
  }

  // 360dialog's partner webhook envelope; direct client webhooks normally use Meta's entry/changes shape.
  if (root.event && root.data) {
    const field = root.event === "message" ? "messages" : root.event;
    const value = root.data as WhatsAppChangeValue;
    yield { field, value };
  }
}

function mensagemTexto(message: MensagemWebhook) {
  const value = message as MensagemWebhook & {
    image?: { caption?: string };
    video?: { caption?: string };
    document?: { caption?: string; filename?: string };
    location?: { name?: string; address?: string };
    button?: { text?: string; payload?: string };
  };
  return value.text?.body || value.button?.text || value.interactive?.button_reply?.title ||
    value.interactive?.list_reply?.title || value.image?.caption || value.video?.caption ||
    value.document?.caption || (value.document?.filename ? `[Documento: ${value.document.filename}]` : "");
}

function unidadeDoValor(value: WhatsAppChangeValue): Unit["id"] | "unknown" {
  return resolveUnitFromWhatsApp({
    displayPhone: value.metadata?.display_phone_number,
    phoneNumberId: value.metadata?.phone_number_id,
  });
}

function *historyMessages(value: WhatsAppChangeValue, agora: number) {
  const unidade = unidadeDoValor(value);
  const canal = value.metadata?.phone_number_id;
  const telefoneLoja = digitsOnly(value.metadata?.display_phone_number || "");
  if (unidade === "unknown" || !canal || !/^\d{5,24}$/.test(canal)) return;
  for (const history of Array.isArray(value.history) ? value.history : []) {
    for (const thread of Array.isArray(history.threads) ? history.threads : []) {
      const telefoneThread = thread.id || "";
      for (const message of Array.isArray(thread.messages) ? thread.messages : []) {
        if (!message?.id || message.type === "reaction") continue;
        const enviadoPelaLoja = Boolean(message.to) || digitsOnly(message.from || "") === telefoneLoja;
        const telefone = enviadoPelaLoja ? (message.to || telefoneThread) : (message.from || telefoneThread);
        const timestamp = Number(message.timestamp) * 1000;
        if (!WHATSAPP_TELEFONE.test(telefone) || !Number.isFinite(timestamp) || timestamp <= 0) continue;
        const texto = mensagemTexto(message);
        yield {
          id: message.id,
          unidade,
          canal,
          telefone,
          bsuid: enviadoPelaLoja ? (message.to_user_id || "") : (message.from_user_id || ""),
          tipo: enviadoPelaLoja ? (message.to ? "celular" : "saida") : "entrada",
          nome: "",
          texto: texto.trim() ? texto.slice(0, 4096) : `[${TIPOS_MIDIA[message.type ?? ""] || "Mensagem sem texto"}]`,
          criadaEm: new Date(Math.min(timestamp, agora)).toISOString(),
          historico: true,
        } as const;
      }
    }
  }
}

export function extrairContatosCoexistencia(payload: unknown): ContatoCoexistencia[] {
  const contatos: ContatoCoexistencia[] = [];
  for (const { field, value } of whatsappChanges(payload)) {
    if (field !== "smb_app_state_sync") continue;
    const unidade = unidadeDoValor(value);
    if (unidade === "unknown") continue;
    for (const item of Array.isArray(value.state_sync) ? value.state_sync : []) {
      if (item.type !== "contact" || item.action === "delete") continue;
      const telefone = digitsOnly(item.contact?.phone_number || "");
      if (!WHATSAPP_TELEFONE.test(telefone)) continue;
      const nome = (item.contact?.full_name || item.contact?.first_name || "").trim().slice(0, 100);
      contatos.push({ unidade, telefone, nome });
    }
  }
  return contatos;
}
function* inboundValues(payload: unknown) {
  for (const { field, value } of whatsappChanges(payload)) {
    if ((field && field !== "messages") || !Array.isArray(value.messages)) continue;
    const unitId = resolveUnitFromWhatsApp({
      displayPhone: value.metadata?.display_phone_number,
      phoneNumberId: value.metadata?.phone_number_id,
    });
    for (const message of value.messages) {
      if (typeof message?.id !== "string" || !message.id) continue;
      yield { message, unitId, value, id: message.id };
    }
  }
}

export function extractInboundMessages(payload: unknown): InboundWhatsAppMessage[] {
  return Array.from(inboundValues(payload), ({ message, unitId, value, id }) => ({
    id,
    type: message.type || "unknown",
    unitId,
    phoneNumberId: value.metadata?.phone_number_id,
  }));
}

export type MensagemCrmWhatsApp = {
  id: string;
  unidade: Unit["id"];
  canal: string;
  telefone: string;
  bsuid: string;
  tipo: "entrada" | "celular" | "saida";
  nome: string;
  texto: string;
  criadaEm: string;
  historico?: boolean;
};

const TIPOS_MIDIA: Record<string, string> = {
  audio: "Áudio",
  document: "Documento",
  image: "Imagem",
  location: "Localização",
  contacts: "Contato",
  sticker: "Figurinha",
  video: "Vídeo",
};

export const WHATSAPP_TELEFONE = /^\d{8,15}$/;
export const WHATSAPP_BSUID = /^[A-Z]{2}\.\d{1,32}$/;

export function extrairMensagensCrm(payload: unknown, agora = Date.now()): MensagemCrmWhatsApp[] {
  const mensagens: MensagemCrmWhatsApp[] = [];
  for (const { field, value } of whatsappChanges(payload)) {
    if (field === "history") {
      mensagens.push(...historyMessages(value, agora));
      continue;
    }
    const celular = field === "smb_message_echoes";
    if (field && field !== "messages" && !celular) continue;
    const lote = celular ? value.message_echoes : value.messages;
    const canal = value.metadata?.phone_number_id;
    if (!Array.isArray(lote) || typeof canal !== "string" || !/^\d{5,24}$/.test(canal)) continue;
    const unidade = resolveUnitFromWhatsApp({
      displayPhone: value.metadata?.display_phone_number,
      phoneNumberId: canal,
    });
    if (unidade === "unknown") continue;
    const contatos = Array.isArray(value.contacts) ? value.contacts : [];
    for (const message of lote) {
      if (typeof message?.id !== "string" || !message.id || message.type === "reaction") continue;
      const numero = celular ? message.to : message.from;
      const identificador = celular ? message.to_user_id : message.from_user_id;
      const contato = contatos.find((item) => item && ((numero && item.wa_id === numero) ||
        (identificador && item.user_id === identificador))) ?? (!celular && lote.length === 1 ? contatos[0] : undefined);
      const telefone = numero || contato?.wa_id || "";
      const bsuid = identificador || contato?.user_id || "";
      const telefoneValido = WHATSAPP_TELEFONE.test(telefone) ? telefone : "";
      const bsuidValido = WHATSAPP_BSUID.test(bsuid) ? bsuid : "";
      const timestamp = Number(message.timestamp) * 1000;
      if ((!telefoneValido && !bsuidValido) || !Number.isFinite(timestamp) || timestamp <= 0) continue;
      const nome = contato?.profile?.name || contato?.profile?.username || "";
      const texto = mensagemTexto(message);
      mensagens.push({
        id: message.id,
        unidade,
        canal,
        telefone: telefoneValido,
        bsuid: bsuidValido,
        tipo: celular ? "celular" : "entrada",
        nome: typeof nome === "string" ? nome.trim().slice(0, 120) : "",
        texto: typeof texto === "string" && texto.trim()
          ? texto.slice(0, 4096)
          : `[${TIPOS_MIDIA[message.type ?? ""] || "Mensagem sem texto"}]`,
        criadaEm: new Date(Math.min(timestamp, agora)).toISOString(),
      });
    }
  }
  return mensagens;
}

function toHex(buffer: ArrayBuffer) {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(left: string, right: string) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return diff === 0;
}

export async function verifyWhatsAppSignature(rawBody: string, signatureHeader: string | null, appSecret: string) {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const expected = signatureHeader.slice("sha256=".length).toLowerCase();
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody));
  return timingSafeEqual(toHex(digest), expected);
}

export function provedorWhatsApp() {
  return process.env.WHATSAPP_PROVIDER?.trim().toLowerCase() === "360dialog" ? "360dialog" : "meta";
}

export function verify360DialogWebhookSecret(supplied: string | null) {
  const expected = process.env.WHATSAPP_360DIALOG_WEBHOOK_SECRET?.trim();
  if (!expected || !supplied || supplied.length !== expected.length) return false;
  let diff = 0;
  for (let index = 0; index < expected.length; index += 1) diff |= expected.charCodeAt(index) ^ supplied.charCodeAt(index);
  return diff === 0;
}

function apiKeyForPhone(phoneNumberId: string) {
  const unidade = resolveUnitFromWhatsApp({ phoneNumberId });
  const chavePorUnidade = unidade === "nacoes"
    ? process.env.WHATSAPP_360DIALOG_API_KEY_NACOES
    : unidade === "fatima"
      ? process.env.WHATSAPP_360DIALOG_API_KEY_FATIMA
      : unidade === "itacolomi"
        ? process.env.WHATSAPP_360DIALOG_API_KEY_ITACOLOMI
        : undefined;
  return chavePorUnidade?.trim() || process.env.WHATSAPP_360DIALOG_API_KEY?.trim();
}

export async function sendWhatsAppText(phoneNumberId: string, to: string, body: string) {
  if (!phoneNumberId || !to || !body) return { ok: false as const, error: "missing_config" };

  if (provedorWhatsApp() === "360dialog") {
    const apiKey = apiKeyForPhone(phoneNumberId);
    if (!apiKey) return { ok: false as const, error: "missing_config" };
    if (WHATSAPP_BSUID.test(to)) return { ok: false as const, error: "unsupported_recipient" };
    const response = await fetch(`${DIALOG_API_URL}/messages`, {
      method: "POST",
      signal: AbortSignal.timeout(15_000),
      headers: { "D360-API-KEY": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to,
        type: "text",
        text: { preview_url: false, body },
      }),
    });
    return response.ok ? { ok: true as const } : { ok: false as const, error: `dialog_${response.status}` };
  }

  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  if (!token) return { ok: false as const, error: "missing_config" };

  const response = await fetch(`https://graph.facebook.com/${GRAPH_VERSION}/${phoneNumberId}/messages`, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      ...(WHATSAPP_BSUID.test(to) ? { recipient_type: "individual", recipient: to } : { to }),
      type: "text",
      text: { preview_url: false, body },
    }),
  });

  if (!response.ok) {
    return { ok: false as const, error: `graph_${response.status}` };
  }
  return { ok: true as const };
}

export function webhookConfigStatus() {
  const provider = provedorWhatsApp();
  const apiKeysReady = Boolean(
    process.env.WHATSAPP_360DIALOG_API_KEY?.trim() ||
    process.env.WHATSAPP_360DIALOG_API_KEY_FATIMA?.trim() ||
    process.env.WHATSAPP_360DIALOG_API_KEY_NACOES?.trim() ||
    process.env.WHATSAPP_360DIALOG_API_KEY_ITACOLOMI?.trim(),
  );
  return {
    provider,
    verifyTokenReady: Boolean(process.env.WHATSAPP_VERIFY_TOKEN?.trim()),
    appSecretReady: Boolean(process.env.WHATSAPP_APP_SECRET?.trim()),
    webhookSecretReady: Boolean(process.env.WHATSAPP_360DIALOG_WEBHOOK_SECRET?.trim()),
    accessTokenReady: provider === "360dialog" ? apiKeysReady : Boolean(process.env.WHATSAPP_ACCESS_TOKEN?.trim()),
    callbackPath: "/api/whatsapp/webhook",
    callbackUrl: `${SITE_URL}/api/whatsapp/webhook`,
    phoneIds: {
      fatima: Boolean(process.env.WHATSAPP_PHONE_ID_FATIMA?.trim()),
      nacoes: Boolean(process.env.WHATSAPP_PHONE_ID_NACOES?.trim()),
      itacolomi: Boolean(process.env.WHATSAPP_PHONE_ID_ITACOLOMI?.trim()),
    },
  };
}
