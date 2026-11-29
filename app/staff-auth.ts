export const STAFF_COOKIE = "__Host-uf_staff";
export const STAFF_SESSION_SECONDS = 60 * 60 * 8;

function staffPassword() {
  return process.env.STAFF_PASSWORD?.trim() || "";
}

function staffSecret() {
  return process.env.STAFF_SECRET?.trim() || staffPassword();
}

export function getStaffCredentials() {
  return {
    user: process.env.STAFF_USER?.trim() || "uniao",
    pass: staffPassword(),
  };
}

export function checkStaffLogin(user: string, pass: string) {
  const expected = getStaffCredentials();
  const login = user.trim();
  if (!pass) return false;
  if (login === expected.user) return Boolean(expected.pass) && sameHex(pass, expected.pass);
  if (!staffSecret()) return false;
  const account = contasDaEquipe().find((conta) => conta.usuario === login);
  return Boolean(account && sameHex(pass, account.senha));
}

export type PapelStaff = "admin" | "gerente" | "atendente";
type ContaStaff = { usuario: string; nome: string; senha: string; papel: PapelStaff };

function contasDaEquipe(): ContaStaff[] {
  if (!process.env.STAFF_ACCOUNTS_JSON) return [];
  try {
    const contas: unknown = JSON.parse(process.env.STAFF_ACCOUNTS_JSON);
    if (!Array.isArray(contas)) return [];
    const principal = getStaffCredentials().user;
    const nomes = new Set([principal]);
    return contas.flatMap((conta: Partial<ContaStaff> | null) => {
      const usuario = typeof conta?.usuario === "string" ? conta.usuario.trim() : "";
      const nome = typeof conta?.nome === "string" ? conta.nome.trim() : "";
      const senha = conta?.senha;
      if (!/^[a-zA-Z0-9_-]{2,50}$/.test(usuario) || nomes.has(usuario) ||
          !nome || nome.length > 80 || typeof senha !== "string" || senha.length < 12) return [];
      nomes.add(usuario);
      const papel = conta?.papel === "admin" || conta?.papel === "gerente" ? conta.papel : "atendente";
      return [{ usuario, nome, senha, papel }];
    });
  } catch {
    return [];
  }
}

export function operadoresStaff() {
  const principal = getStaffCredentials();
  return [
    { usuario: principal.user, nome: principal.user === "demo" ? "Atendente demo" : "Equipe União Farma" },
    ...contasDaEquipe().map(({ usuario, nome }) => ({ usuario, nome })),
  ];
}

export function papelStaff(usuario: string): PapelStaff {
  if (usuario === getStaffCredentials().user) return "admin";
  return contasDaEquipe().find((conta) => conta.usuario === usuario)?.papel ?? "atendente";
}

async function hmacHex(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function sameHex(left: string, right: string) {
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return diff === 0;
}

export async function createStaffSession(usuario = getStaffCredentials().user) {
  const secret = staffSecret();
  if (!secret) throw new Error("STAFF_SECRET ou STAFF_PASSWORD ausente");
  const expires = String(Date.now() + STAFF_SESSION_SECONDS * 1000);
  const login = encodeURIComponent(usuario).replace(/\./g, "%2E");
  const payload = `v2.${expires}.${login}`;
  return `${payload}.${await hmacHex(payload, secret)}`;
}

export async function usuarioDaSessaoStaff(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  const secret = staffSecret();
  if (!secret) return null;
  const parts = token.split(".");
  const [versao, expires, login] = parts;
  const antiga = versao === "v1" && parts.length === 3;
  if (!antiga && (versao !== "v2" || parts.length !== 4)) return null;
  const expiry = Number(expires);
  if (!Number.isFinite(expiry) || expiry < Date.now()) return null;
  const expected = await hmacHex(parts.slice(0, -1).join("."), secret);
  if (!sameHex(parts.at(-1)!, expected)) return null;
  const principal = getStaffCredentials().user;
  if (antiga) return principal;
  const usuario = decodeURIComponent(login);
  return usuario === principal || contasDaEquipe().some((conta) => conta.usuario === usuario) ? usuario : null;
}

export async function verifyStaffSession(token: string | undefined) {
  return Boolean(await usuarioDaSessaoStaff(token));
}
