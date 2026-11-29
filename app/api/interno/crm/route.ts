import type { NextRequest } from "next/server";
import { STAFF_COOKIE, operadoresStaff, papelStaff, usuarioDaSessaoStaff } from "../../../staff-auth";
import {
  alterarConversaCrm,
  auditoriaCrm,
  buscarPedidosCrm,
  detalharConversaCrm,
  envioCrmDisponivel,
  ErroCrm,
  ESTADOS_CRM,
  listarConversasCrm,
  listarClientesCrm,
  indicadoresCrm,
  modoCrm,
  respostasRapidasCrm,
  salvarAuditoriaCrm,
  salvarContatoCrm,
  salvarRespostaRapidaCrm,
  type EstadoCrm,
} from "../../../whatsapp-crm-store";

export const dynamic = "force-dynamic";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function falha(error: unknown) {
  if (error instanceof ErroCrm) return json({ erro: error.message }, error.status);
  console.error("[whatsapp-crm] Falha de armazenamento.");
  return json({ erro: "Não foi possível acessar o CRM. Tente novamente." }, 503);
}

const ID_VALIDO = /^(?:demo:\d{8,15}|\d{5,24}:(?:\d{8,15}|[A-Z]{2}\.\d{1,32}))$/;
const CODIGO_PEDIDO = /^[A-Z0-9]{4}$/;
const ID_PEDIDO = /^(?:[\da-f-]{36}|demo-(?:nacoes|fatima|itacolomi))$/i;

export async function GET(request: NextRequest) {
  try {
    const usuario = await usuarioDaSessaoStaff(request.cookies.get(STAFF_COOKIE)?.value);
    if (!usuario) return json({ erro: "Entre no painel da equipe para acessar o CRM." }, 401);
    const url = new URL(request.url);
    const modo = modoCrm(url);
    const id = url.searchParams.get("id");
    const envioDisponivel = envioCrmDisponivel(modo);
    const papel = papelStaff(usuario);
    const recurso = url.searchParams.get("recurso");
    if (recurso === "clientes") return papel === "atendente" ? json({ erro: "Acesso restrito à gerência." }, 403) : json({ clientes: await listarClientesCrm(modo, url.searchParams.get("q") || "") });
    if (recurso === "respostas") return json({ respostas: await respostasRapidasCrm(modo) });
    if (recurso === "indicadores") return papel === "atendente" ? json({ erro: "Acesso restrito à gerência." }, 403) : json({ indicadores: await indicadoresCrm(modo, Number(url.searchParams.get("dias")) === 30 ? 30 : 7) });
    if (recurso === "auditoria") return papel === "atendente" ? json({ erro: "Acesso restrito à gerência." }, 403) : json({ auditoria: await auditoriaCrm(modo) });
    if (id === null) return json({ modo, envioDisponivel, usuario, papel, podeGerenciar: papel !== "atendente", operadores: operadoresStaff(), respostas: await respostasRapidasCrm(modo), conversas: await listarConversasCrm(modo, url.searchParams.get("q") || "") });
    if (!ID_VALIDO.test(id)) return json({ erro: "Conversa inválida." }, 400);
    const codigo = url.searchParams.get("pedido")?.trim().toUpperCase();
    if (codigo !== undefined) {
      if (!CODIGO_PEDIDO.test(codigo)) return json({ erro: "Informe os quatro caracteres do código do pedido." }, 400);
      return json({ pedidos: await buscarPedidosCrm(modo, id, codigo) });
    }
    return json({ modo, envioDisponivel, ...await detalharConversaCrm(modo, id) });
  } catch (error) {
    return falha(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const usuario = await usuarioDaSessaoStaff(request.cookies.get(STAFF_COOKIE)?.value);
    if (!usuario) return json({ erro: "Entre no painel da equipe para acessar o CRM." }, 401);
    const url = new URL(request.url);
    const origem = request.headers.get("origin");
    if (origem && origem !== url.origin) return json({ erro: "Origem inválida." }, 403);
    const modo = modoCrm(url);
    if (!request.headers.get("content-type")?.startsWith("application/json")) {
      return json({ erro: "Envie dados no formato JSON." }, 415);
    }
    const corpo = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!corpo || typeof corpo.acao !== "string") return json({ erro: "Ação inválida." }, 400);
    const { acao } = corpo;
    const valor = typeof corpo.valor === "string" ? corpo.valor.trim() : "";
    const papel = papelStaff(usuario);

    if (acao === "salvar_contato") {
      if (papel === "atendente") return json({ erro: "Somente gerentes podem cadastrar ou editar contatos." }, 403);
      const nome = typeof corpo.nome === "string" ? corpo.nome.trim() : "";
      const telefone = typeof corpo.telefone === "string" ? corpo.telefone.replace(/\D/g, "") : "";
      const unidade = typeof corpo.unidade === "string" ? corpo.unidade : "";
      const observacoes = typeof corpo.observacoes === "string" ? corpo.observacoes.trim() : "";
      const contatoId = typeof corpo.contatoId === "string" ? corpo.contatoId : undefined;
      const conversaId = typeof corpo.conversaId === "string" ? corpo.conversaId : undefined;
      if (nome.length < 2 || nome.length > 100 || telefone.length < 10 || telefone.length > 15 || !["nacoes", "fatima", "itacolomi"].includes(unidade) || observacoes.length > 1000 || (contatoId && (!new RegExp(`^${modo}:(nacoes|fatima|itacolomi):\\d{10,15}$`).test(contatoId))) || (conversaId && !ID_VALIDO.test(conversaId))) return json({ erro: "Confira nome, telefone, unidade e observações do contato." }, 400);
      const idContato = await salvarContatoCrm(modo, { id: contatoId, conversaId, nome, telefone, unidade, observacoes }, usuario);
      return json({ ok: true, contatoId: idContato });
    }
    if (acao === "salvar_resposta") {
      if (papel === "atendente") return json({ erro: "Somente gerentes podem editar respostas rápidas." }, 403);
      const respostaId = typeof corpo.respostaId === "string" ? corpo.respostaId.trim() : "";
      const titulo = typeof corpo.titulo === "string" ? corpo.titulo.trim() : "";
      const texto = typeof corpo.texto === "string" ? corpo.texto.trim() : "";
      if (!/^[a-z0-9_-]{2,40}$/i.test(respostaId) || titulo.length < 2 || titulo.length > 60 || texto.length < 3 || texto.length > 1000) return json({ erro: "Confira o título e o texto da resposta rápida." }, 400);
      await salvarRespostaRapidaCrm(modo, respostaId, titulo, texto, usuario);
      return json({ ok: true });
    }
    if (typeof corpo.id !== "string" || !ID_VALIDO.test(corpo.id)) return json({ erro: "Conversa inválida." }, 400);
    const { id } = corpo;

    if (acao === "status" && ESTADOS_CRM.includes(valor as EstadoCrm)) {
      await alterarConversaCrm(modo, id, { acao, valor: valor as EstadoCrm }, usuario);
    } else if (acao === "ler" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(valor)) {
      await alterarConversaCrm(modo, id, { acao, valor }, usuario);
    } else if (acao === "nota" && valor && valor.length <= 4096) {
      await alterarConversaCrm(modo, id, { acao, valor }, usuario);
    } else if (acao === "assumir" || acao === "liberar") {
      await alterarConversaCrm(modo, id, { acao }, usuario);
    } else if (acao === "transferir" && valor !== usuario && operadoresStaff().some((operador) => operador.usuario === valor)) {
      await alterarConversaCrm(modo, id, { acao, valor }, usuario);
    } else if (acao === "vincular_pedido" && typeof corpo.valor === "string" && (!valor || ID_PEDIDO.test(valor))) {
      await alterarConversaCrm(modo, id, { acao, valor }, usuario);
    } else if (acao === "responder" && valor && valor.length <= 4096) {
      const solicitacaoId = corpo.solicitacaoId ?? crypto.randomUUID();
      if (typeof solicitacaoId !== "string" || !/^[\da-f-]{36}$/i.test(solicitacaoId)) {
        return json({ erro: "Identificador de envio inválido." }, 400);
      }
      await alterarConversaCrm(modo, id, { acao, valor, solicitacaoId }, usuario);
    } else {
      return json({ erro: "Ação ou conteúdo inválido." }, 400);
    }
    await salvarAuditoriaCrm(modo, "conversa", id, String(acao), usuario);
    return json({ ok: true });
  } catch (error) {
    return falha(error);
  }
}
