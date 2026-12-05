"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertTriangle, ArrowLeft, ArrowUpRight, Check, Clock3, MessageCircle, Package, Plus, RefreshCw, Search, Send, Sparkles, UserRound, UsersRound, X } from "lucide-react";
import { WHATSAPP_SLA } from "../../site-config";
import { linkSeparacaoDoPedido } from "../../pedido-vinculado";
import CrmPedido, { resumoPedido, type PedidoVinculado } from "./CrmPedido";
import CrmGestao from "./CrmGestao";

type Status = "novo" | "em_atendimento" | "aguardando" | "aguardando_loja" | "encerrado";
type Conversa = {
  id: string; nome: string; telefone: string; status: Status; atualizadoEm: string;
  ultimaEntradaEm: string | null; preview: string; naoLidas: number; unidade?: string;
  pendenteDesde: string | null; responsavel: string | null;
};
type Mensagem = { id: string; tipo: "entrada" | "saida" | "nota"; texto: string; criadaEm: string; origem?: "celular" | null };
type Detalhe = { conversa: Conversa; mensagens: Mensagem[]; pedido: PedidoVinculado | null; modo?: "demo" | "real"; envioDisponivel?: boolean };
type Operador = { usuario: string; nome: string };
type RespostaRapida = { id: string; titulo: string; texto: string };
type View = "atendimentos" | "clientes" | "indicadores" | "auditoria" | "respostas";
const statusLabel: Record<Status, string> = {
  novo: "Novo", em_atendimento: "Em atendimento", aguardando: "Aguardando cliente",
  aguardando_loja: "Aguardando loja", encerrado: "Encerrado",
};
const displayName = (name: string, phone: string) => name.trim() || phone || "Contato sem nome";
const initials = (name: string, phone = "") => displayName(name, phone).split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
const time = (value?: string | null) => value ? new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(value)) : "";
const fullDate = (value?: string | null) => value ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(value)) : "";
const formatWait = (ms: number) => ms < 60_000 ? "< 1 min" : ms < 3_600_000 ? `${Math.floor(ms / 60_000)} min` : ms < 86_400_000 ? `${Math.floor(ms / 3_600_000)} h` : `${Math.floor(ms / 86_400_000)} d`;
export default function CrmClient() {
  const [items, setItems] = useState<Conversa[]>([]);
  const [activeId, setActiveId] = useState("");
  const [detailState, setDetailState] = useState<{ id: string; data: Detalhe } | null>(null);
  const [filter, setFilter] = useState("pendentes");
  const [unitFilter, setUnitFilter] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [user, setUser] = useState("");
  const [operators, setOperators] = useState<Operador[]>([]);
  const [quickReplies, setQuickReplies] = useState<RespostaRapida[]>([]);
  const [role, setRole] = useState("atendente");
  const [view, setView] = useState<View>("atendimentos");
  const [showOrder, setShowOrder] = useState(false);
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [noteMode, setNoteMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState<number>();
  const [error, setError] = useState("");
  const [mobileChat, setMobileChat] = useState(false);
  const [mode, setMode] = useState<"demo" | "real" | null>(null);
  const [sendingAvailable, setSendingAvailable] = useState(true);
  const activeIdRef = useRef(activeId);
  const draftByConversation = useRef(new Map<string, string>());
  const requestIds = useRef(new Map<string, string>());
  const readTimestamps = useRef(new Set<string>());
  const detailRequest = useRef(0);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const readerNearEnd = useRef(true);
  const detail = detailState?.id === activeId ? detailState.data : null;
  const lastMessage = detail?.mensagens.at(-1)?.id;
  const linkSeparacao = detail?.pedido?.status !== "cancelada" ? linkSeparacaoDoPedido(detail?.pedido?.id) : null;

  useEffect(() => {
    const area = messageListRef.current;
    if (area && readerNearEnd.current) area.scrollTop = area.scrollHeight;
  }, [activeId, lastMessage]);
  const loadDetail = useCallback(async (id: string) => {
    const solicitacao = ++detailRequest.current;
    const res = await fetch(`/api/interno/crm?id=${encodeURIComponent(id)}`, { cache: "no-store" });
    const data = await res.json();
    if (!res.ok) throw new Error(data.erro || "Não foi possível abrir a conversa agora. Confira a internet e tente novamente.");
    if (activeIdRef.current !== id || solicitacao !== detailRequest.current) return data as Detalhe;
    setNow(Date.now());
    setDetailState({ id, data });
    if (data.modo) setMode(data.modo);
    if (typeof data.envioDisponivel === "boolean") setSendingAvailable(data.envioDisponivel);
    const timestamp = data.conversa?.ultimaEntradaEm;
    const key = `${id}:${timestamp || ""}`;
    if (id === activeIdRef.current && data.conversa?.naoLidas > 0 && timestamp && !readTimestamps.current.has(key)) {
      readTimestamps.current.add(key);
      try {
        const readRes = await fetch("/api/interno/crm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, acao: "ler", valor: timestamp }) });
        if (readRes.ok) {
          const listRes = await fetch("/api/interno/crm", { cache: "no-store" });
          const listData = await listRes.json(); if (listRes.ok) setItems(listData.conversas || []);
          const latestRes = await fetch(`/api/interno/crm?id=${encodeURIComponent(id)}`, { cache: "no-store" });
          const latest = await latestRes.json();
          if (latestRes.ok && activeIdRef.current === id && solicitacao === detailRequest.current) setDetailState({ id, data: latest });
        }
      } catch {
        // A próxima atualização tenta marcar a leitura novamente.
      } finally {
        readTimestamps.current.delete(key);
      }
    }
    return data as Detalhe;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/interno/crm?q=${encodeURIComponent(query)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.erro || "Não foi possível carregar as conversas agora. Confira a internet e toque em atualizar.");
      const conversations: Conversa[] = data.conversas || [];
      setNow(Date.now());
      if (data.modo) setMode(data.modo);
      if (typeof data.usuario === "string") setUser(data.usuario);
      if (typeof data.papel === "string") setRole(data.papel);
      if (Array.isArray(data.operadores)) setOperators(data.operadores);
      if (Array.isArray(data.respostas)) setQuickReplies(data.respostas);
      if (typeof data.envioDisponivel === "boolean") setSendingAvailable(data.envioDisponivel);
      setItems(conversations);
      setActiveId((current) => current && conversations.some((c) => c.id === current) ? current : "");
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar as conversas agora. Confira a internet e toque em atualizar."); }
    finally { setLoading(false); }
  }, [query]);

  useEffect(() => { const initial = window.setTimeout(() => void refresh(), 0); const timer = window.setInterval(() => { void refresh(); if (activeId) void loadDetail(activeId).catch(() => {}); }, 30000); return () => { window.clearTimeout(initial); window.clearInterval(timer); }; }, [refresh, activeId, loadDetail]);
  useEffect(() => { activeIdRef.current = activeId; }, [activeId]);
  useEffect(() => {
    if (!activeId) return;
    let live = true;
    (async () => {
      try {
        await loadDetail(activeId);
      } catch (e) { if (live) setError(e instanceof Error ? e.message : "Não foi possível abrir a conversa agora. Confira a internet e tente novamente."); }
    })();
    return () => { live = false; };
  }, [activeId, loadDetail]);

  const visible = useMemo(() => items.filter((c) => {
    const matchesFilter = filter === "todas" || (filter === "pendentes" ? Boolean(c.pendenteDesde) :
      filter === "nao_lidas" ? c.naoLidas > 0 : c.status === filter);
    const matchesOwner = !ownerFilter || (ownerFilter === "minhas" ? c.responsavel === user : !c.responsavel);
    return matchesFilter && matchesOwner && (!unitFilter || c.unidade === unitFilter);
  }), [items, filter, ownerFilter, user, unitFilter]);
  const units = useMemo(() => Array.from(new Set(items.map((item) => item.unidade).filter((unit): unit is string => Boolean(unit)))), [items]);
  const active = detail?.conversa || items.find((c) => c.id === activeId) || null;
  const occupied = Boolean(active?.responsavel && active.responsavel !== user);
  const inactiveOwner = occupied && !operators.some((item) => item.usuario === active?.responsavel);
  const ownerName = (id: string | null) => id ? operators.find((item) => item.usuario === id)?.nome ?? "Conta inativa" : "Sem responsável";
  const withinWindow = Boolean(active?.ultimaEntradaEm && now && now - new Date(active.ultimaEntradaEm).getTime() < 24 * 60 * 60 * 1000);
  const unreadCount = items.reduce((sum, c) => sum + (c.naoLidas || 0), 0);
  const hasFilter = filter !== "todas" || Boolean(unitFilter || ownerFilter) || query.trim().length > 0;
  const kpi = useMemo(() => {
    const pendingList = items.filter((c) => c.pendenteDesde);
    let slaOverdueCount = 0;
    let longestWaitMs = 0;
    if (now) {
      for (const c of pendingList) {
        if (!c.pendenteDesde) continue;
        const waitMs = Math.max(0, now - Date.parse(c.pendenteDesde));
        if (waitMs > 5 * 60 * 1000) slaOverdueCount += 1;
        if (waitMs > longestWaitMs) longestWaitMs = waitMs;
      }
    }
    const inProgressCount = items.filter((c) => c.status === "em_atendimento").length;
    const waitingCount = items.filter((c) => c.status === "aguardando").length;
    const waitingShopCount = items.filter((c) => c.status === "aguardando_loja").length;
    const openCount = items.filter((c) => c.status !== "encerrado").length;
    const closedCount = items.length - openCount;
    const openWindowCount = now ? items.filter((c) => c.ultimaEntradaEm && now - Date.parse(c.ultimaEntradaEm) < 24 * 60 * 60 * 1000).length : 0;
    return { pendingCount: pendingList.length, slaOverdueCount, longestWaitMs, inProgressCount, waitingCount, waitingShopCount, openCount, closedCount, openWindowCount };
  }, [items, now]);

  const action = async (acao: string, valor?: string, id = activeId) => {
    if (!id || busy) return false;
    setBusy(true);
    try {
      const key = `${id}:${valor || ""}`;
      let requestId: string | undefined;
      if (acao === "responder" && typeof globalThis.crypto?.randomUUID === "function") {
        requestId = requestIds.current.get(key) || globalThis.crypto.randomUUID();
        requestIds.current.set(key, requestId);
      }
      const res = await fetch("/api/interno/crm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, acao, ...(valor !== undefined ? { valor } : {}), ...(requestId ? { solicitacaoId: requestId } : {}) }) });
      const data = await res.json();
      if (!res.ok || data.erro) throw new Error(data.erro || "Não foi possível concluir agora. Confira a internet e tente novamente — seu texto foi mantido.");
      if (requestId) requestIds.current.delete(key);
      await refresh();
      if (activeIdRef.current === id) await loadDetail(id);
      return true;
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível concluir agora. Confira a internet e tente novamente — seu texto foi mantido."); return false; }
    finally { setBusy(false); }
  };
  const selectConversation = (id: string) => {
    draftByConversation.current.set(activeId, draft);
    setDraft(draftByConversation.current.get(id) || "");
    readerNearEnd.current = true;
    setNoteDraft(""); setNoteMode(false); setShowOrder(false); activeIdRef.current = id; setActiveId(id); setMobileChat(true);
  };
  const submit = async (event: FormEvent) => { event.preventDefault(); const targetId = activeId; const message = draft.trim(); if (!message || !withinWindow || message.length > 4096) return; if (await action("responder", message, targetId)) { draftByConversation.current.delete(targetId); if (activeIdRef.current === targetId) setDraft(""); } };
  const changeStatus = (event: React.ChangeEvent<HTMLSelectElement>) => { void action("status", event.target.value); };
  const addNote = async () => { const note = noteDraft.trim(); if (note && await action("nota", note)) { setNoteDraft(""); setNoteMode(false); } };
  const applyQuickReply = (text: string) => { setDraft(text); if (activeId) draftByConversation.current.set(activeId, text); };
  const toggleFilter = (target: string) => {
    if (filter === target) {
      setFilter("todas");
      setQuery("");
    } else {
      setFilter(target);
    }
  };
  const whatsapp = mode === "real" && active?.telefone ? `https://wa.me/${active.telefone}` : null;
  const openContactConversation = (telefone: string) => {
    setView("atendimentos"); setFilter("todas"); setQuery(telefone);
    const found = items.find((item) => item.telefone.replace(/\D/g, "") === telefone.replace(/\D/g, ""));
    if (found) selectConversation(found.id);
  };
  const tabs: Array<[View, string]> = [["atendimentos", "Atendimentos"]];
  if (role !== "atendente") tabs.push(["clientes", "Clientes"], ["indicadores", "Desempenho"], ["auditoria", "Auditoria"]);
  tabs.push(["respostas", "Respostas rápidas"]);

  return <main className="crm-page">
    <header className="crm-header">
      <div><p className="crm-eyebrow"><span className="crm-live-dot" /> CENTRAL DE RELACIONAMENTO</p><h1>CRM WhatsApp</h1><p className="crm-subtitle">Conversas das lojas em um só lugar. Meta da equipe: primeira resposta {WHATSAPP_SLA}.</p></div>
      <div className="crm-header-actions"><div className="crm-agent"><span className="crm-agent-avatar">UF</span><span><strong>{user ? ownerName(user) : "Equipe União Farma"}</strong><small>Central de atendimento</small></span>{mode === "real" && sendingAvailable && <span className="crm-online" />}</div></div>
    </header>
    <nav className="crm-main-tabs" aria-label="Seções do CRM">
      {tabs.map(([value, label]) => <button key={value} type="button" aria-current={view === value ? "page" : undefined} onClick={() => { setView(value); if (value !== "atendimentos") { setMobileChat(false); setQuery(""); } }}>{label}</button>)}
    </nav>
    {view !== "atendimentos" ? <CrmGestao view={view} podeGerenciar={role !== "atendente"} query={query} onQuery={setQuery} onOpenConversation={openContactConversation} /> : <>
    <section className="crm-stats" aria-label="Indicadores de atendimento">
      <button
        type="button"
        className={`crm-stat${kpi.slaOverdueCount > 0 ? " is-alert" : ""}${filter === "pendentes" ? " is-selected" : ""}`}
        aria-pressed={filter === "pendentes"}
        onClick={() => toggleFilter("pendentes")}
      >
        <span className={`crm-stat-icon ${kpi.slaOverdueCount > 0 ? "red" : "amber"}`}>
          {kpi.slaOverdueCount > 0 ? <AlertTriangle size={17} /> : <Sparkles size={17} />}
        </span>
        <span className="crm-stat-body">
          <span className="crm-stat-label">Precisa de resposta</span>
          <strong>{kpi.pendingCount}</strong>
          <small className="crm-stat-meta">
            {kpi.slaOverdueCount > 0
              ? `${kpi.slaOverdueCount} acima de 5 min · máx. ${formatWait(kpi.longestWaitMs)}`
              : kpi.pendingCount > 0
              ? "Dentro da meta de 5 min"
              : "Fila em dia · nenhuma pendente"}
          </small>
        </span>
      </button>
      <button
        type="button"
        className={`crm-stat${filter === "em_atendimento" ? " is-selected" : ""}`}
        aria-pressed={filter === "em_atendimento"}
        onClick={() => toggleFilter("em_atendimento")}
      >
        <span className="crm-stat-icon green"><UsersRound size={17} /></span>
        <span className="crm-stat-body">
          <span className="crm-stat-label">Em atendimento</span>
          <strong>{kpi.inProgressCount}</strong>
          <small className="crm-stat-meta">{kpi.waitingCount} aguardando cliente · {kpi.waitingShopCount} aguardando loja</small>
        </span>
      </button>
      <button
        type="button"
        className={`crm-stat${filter === "todas" && !query.trim() ? " is-selected" : ""}`}
        aria-pressed={filter === "todas" && !query.trim()}
        onClick={() => { setFilter("todas"); setQuery(""); }}
      >
        <span className="crm-stat-icon purple"><MessageCircle size={17} /></span>
        <span className="crm-stat-body">
          <span className="crm-stat-label">Fila ativa</span>
          <strong>{kpi.openCount}</strong>
          <small className="crm-stat-meta">{`${kpi.closedCount} encerradas · ${items.length} no total`}</small>
        </span>
      </button>
      <div className="crm-service">
        <span className="crm-service-icon"><Clock3 size={17} /></span>
        <span className="crm-service-body">
          <strong>{mode === "demo" ? "Modo demonstração" : mode === "real" ? "WhatsApp conectado" : "Verificando canal"}</strong>
          <small>
            {mode === "demo"
              ? `Envio simulado · ${kpi.openWindowCount} janelas 24h`
              : mode === "real"
              ? `${kpi.openWindowCount} janelas 24h · às ${now ? time(new Date(now).toISOString()) : "—"}`
              : "Conferindo conexão…"}
          </small>
        </span>
        <button type="button" className="crm-service-refresh" onClick={() => void refresh()} aria-label="Atualizar indicadores e conversas" title="Atualizar agora">
          <RefreshCw size={15} />
        </button>
      </div>
    </section>
    {error && <div className="crm-error" role="alert">{error}<button onClick={() => setError("")}>Fechar</button></div>}
    <section className={`crm-workspace ${mobileChat ? "show-chat" : ""}`} aria-label="Caixa de entrada">
      <aside className="crm-inbox">
        <div className="crm-inbox-heading"><div><h2>Caixa de entrada</h2><span>{items.length} conversas</span></div></div>
        <label className="crm-search"><Search size={16} /><input type="search" placeholder="Buscar nome, telefone ou mensagem..." value={query} onChange={(e) => setQuery(e.target.value)} /></label>
        <div className="crm-filters" role="group" aria-label="Filtrar por situação">
          {[["pendentes", "Precisa de resposta"], ["todas", "Todas"], ["nao_lidas", "Não lidas"], ...Object.entries(statusLabel)].map(([value, label]) =>
            <button key={value} type="button" aria-pressed={filter === value} className={filter === value ? "selected" : ""} onClick={() => setFilter(value)}>
              {label}{value === "nao_lidas" && unreadCount > 0 && <i>{unreadCount}</i>}
            </button>
          )}
        </div>
        <div className="crm-filtros-equipe">
          <select aria-label="Filtrar por responsável" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)}>
            <option value="">Todos os responsáveis</option>
            <option value="minhas">Minhas conversas</option>
            <option value="livres">Sem responsável</option>
          </select>
          <select aria-label="Filtrar por unidade" value={unitFilter} onChange={(e) => setUnitFilter(e.target.value)}>
            <option value="">Todas as unidades</option>
            {units.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
          </select>
        </div>
        <div className="crm-list" aria-live="polite">
          {loading ? <div className="crm-list-empty">Carregando conversas…</div> : visible.length ? visible.map((conversation) => <button key={conversation.id} className={`crm-conversation ${activeId === conversation.id ? "active" : ""}`} onClick={() => selectConversation(conversation.id)}>
            <span className={`crm-avatar avatar-${conversation.id.length % 5}`}>{initials(conversation.nome, conversation.telefone)}</span>
            <span className="crm-conversation-content">
              <span className="crm-conversation-top"><strong>{displayName(conversation.nome, conversation.telefone)}</strong><time>{time(conversation.atualizadoEm)}</time></span>
              <span className="crm-preview">{conversation.preview || "Sem mensagens"}</span>
              <span className="crm-conversation-bottom">
                <span className={`crm-pill ${conversation.status}`}>{statusLabel[conversation.status]}</span>
                {conversation.naoLidas > 0 && <span className="crm-unread">{conversation.naoLidas}</span>}
              </span>
              <span className="crm-resumo-fila">
                {ownerName(conversation.responsavel)}
                {conversation.pendenteDesde && now && <span> · Espera {formatWait(Math.max(0, now - Date.parse(conversation.pendenteDesde)))}</span>}
              </span>
            </span>
          </button>) : hasFilter ? <div className="crm-list-empty"><span className="crm-empty-icon"><Search size={20} /></span><strong>{filter === "pendentes" && !unitFilter && !ownerFilter && !query ? "Nenhuma conversa precisa de resposta" : "Nenhuma conversa com estes filtros"}</strong><button type="button" className="crm-clear-filter" onClick={() => { setFilter("todas"); setQuery(""); setUnitFilter(""); setOwnerFilter(""); }}>Ver todas as conversas</button></div> : <div className="crm-list-empty"><span className="crm-empty-icon"><MessageCircle size={20} /></span><strong>Nenhuma conversa por aqui</strong><span>Quando alguém chamar no WhatsApp, a conversa aparece nesta fila.</span></div>}
        </div>
        <div className="crm-inbox-footer"><span className="crm-live-dot" /> Sincronização ativa <button onClick={() => void refresh()} aria-label="Atualizar conversas"><span>↻</span></button></div>
      </aside>
      <section className="crm-thread">
        {active ? <>
          <header className="crm-thread-header">
            <button className="crm-back" onClick={() => setMobileChat(false)} aria-label="Voltar para conversas"><ArrowLeft size={19} /></button>
            <span className="crm-avatar avatar-large">{initials(active.nome, active.telefone)}</span>
            <div className="crm-contact-heading"><h2>{displayName(active.nome, active.telefone)}</h2><span>{active.telefone && <>{active.telefone} <i /></>} {active.unidade || "WhatsApp"} {mode === "demo" && <em className="crm-demo-badge">DEMO</em>}</span></div>
            <div className="crm-thread-actions">{whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className="crm-whatsapp-link"><MessageCircle size={16} /> Abrir WhatsApp <ArrowUpRight size={14} /></a>}</div>
          </header>
          <div className="crm-contact-strip">
            <span><UserRound size={15} /> {ownerName(active.responsavel)}</span>
            <div className="crm-acoes-responsavel">
              {(!active.responsavel || inactiveOwner) && <button type="button" disabled={!detail || busy} onClick={() => void action("assumir")}>Assumir</button>}
              {active.responsavel === user && user && <>
                {operators.length > 1 && <select aria-label="Transferir atendimento" value="" disabled={busy} onChange={(event) => void action("transferir", event.target.value)}>
                  <option value="" disabled>Transferir</option>
                  {operators.filter((operador) => operador.usuario !== user).map((operador) => <option key={operador.usuario} value={operador.usuario}>{operador.nome}</option>)}
                </select>}
                <button type="button" disabled={busy} onClick={() => void action("liberar")}>Liberar</button>
              </>}
              <select aria-label="Status da conversa" value={active.status} onChange={changeStatus} disabled={!detail || busy || occupied}>
                {Object.entries(statusLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
          <div className="crm-messages" aria-live="polite" ref={messageListRef} onScroll={(event) => {
            const area = event.currentTarget;
            readerNearEnd.current = area.scrollHeight - area.scrollTop - area.clientHeight < 60;
          }}>
            <div className="crm-day-divider"><span>Histórico da conversa</span></div>
            <div className="crm-window-note"><Clock3 size={14} /> Resposta livre disponível por 24h após a última mensagem do cliente.</div>
            {detail?.mensagens.map((message) => message.tipo === "nota" ? <div className="crm-note" key={message.id}><Sparkles size={14} /><span><strong>Nota interna</strong>{message.texto}</span><time>{fullDate(message.criadaEm)}</time></div> : <div className={`crm-message ${message.tipo}`} key={message.id}><p>{message.texto}</p><span>{message.origem === "celular" && "WhatsApp Business · "}{time(message.criadaEm)}</span></div>)}
            {!detail && <div className="crm-messages-loading">Abrindo histórico…</div>}
          </div>
          <footer className="crm-composer-area">
            <div className="crm-conversa-atalhos" role="group" aria-label="Ações da conversa">
              <button type="button" disabled={!withinWindow || !sendingAvailable || !detail || occupied} onClick={() => { setNoteMode(false); setShowOrder(false); composerRef.current?.focus(); }}><MessageCircle size={15} /> Responder</button>
              <button type="button" aria-pressed={noteMode} onClick={() => { setShowOrder(false); setNoteMode(!noteMode); }}><Plus size={15} /> Nota interna</button>
              <button type="button" aria-expanded={showOrder} disabled={!detail} onClick={() => { setNoteMode(false); setShowOrder(!showOrder); }}><Package size={15} /> {detail?.pedido ? "Gerenciar pedido" : "Vincular pedido"}</button>
            </div>
            {detail?.pedido && <div className="crm-pedido-resumo">
              <strong>Pedido {detail.pedido.codigo}</strong>
              <span>{resumoPedido(detail.pedido)}</span>
              {linkSeparacao && <a href={linkSeparacao} target="_blank" rel="noopener noreferrer"
                aria-label={`Abrir separação do pedido ${detail.pedido.codigo} em nova aba`}>Abrir separação ↗</a>}
            </div>}
            {showOrder && <CrmPedido key={activeId} conversa={activeId} pedido={detail?.pedido ?? null} bloqueado={busy || occupied} vincular={(id) => action("vincular_pedido", id)} />}
            {noteMode && <div className="crm-note-composer">
              <textarea autoFocus aria-label="Nota interna" maxLength={2000} placeholder="Escreva uma nota visível somente para a equipe…" value={noteDraft} onChange={(e) => setNoteDraft(e.target.value)} rows={2} />
              <div><span>{noteDraft.length}/2000</span><button type="button" onClick={() => { setNoteMode(false); setNoteDraft(""); }} aria-label="Cancelar nota"><X size={14} /></button><button type="button" onClick={() => void addNote()} disabled={busy || !noteDraft.trim()}>Salvar nota</button></div>
            </div>}
            {withinWindow ? <>
              <div className="crm-window-open"><span className="crm-window-check"><Check size={12} /></span> Janela de 24h aberta {mode === "demo" && "· envio simulado"}</div>
              {occupied ? <p className="crm-health-note">A conversa está com {ownerName(active.responsavel)}.</p> : <>
                <p className="crm-health-note">Dúvida clínica: chamar o farmacêutico · Controlados (344/98) e antimicrobianos: só na loja.</p>
                <details className="crm-respostas-rapidas" key={activeId}>
                  <summary>Respostas rápidas</summary>
                  <div className="crm-quick-replies" role="group" aria-label="Respostas rápidas do roteiro">
                    {quickReplies.map((item) => <button key={item.id} type="button" disabled={!sendingAvailable || !detail} onClick={(event) => {
                      applyQuickReply(item.texto);
                      event.currentTarget.closest("details")?.removeAttribute("open");
                      composerRef.current?.focus();
                    }}>{item.titulo}</button>)}
                  </div>
                </details>
              </>}
              <form className="crm-composer" onSubmit={submit}>
                <textarea ref={composerRef} aria-label="Escreva sua mensagem" placeholder="Escreva sua mensagem…" value={draft} maxLength={4096} onChange={(e) => { setDraft(e.target.value); draftByConversation.current.set(activeId, e.target.value); }} rows={1} disabled={!sendingAvailable || !detail || occupied} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }} />
                <button type="submit" className="crm-send" disabled={busy || !sendingAvailable || !detail || occupied || !draft.trim()} aria-label="Enviar mensagem"><Send size={17} /></button>
              </form>
            </> : <div className="crm-window-closed">
              <Clock3 size={18} />
              <div><strong>Janela de 24h encerrada</strong><span>Aguarde uma mensagem do cliente para responder pelo CRM.</span></div>
              {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer">Abrir WhatsApp <ArrowUpRight size={14} /></a>}
            </div>}
          </footer>
        </> : <div className="crm-empty-thread"><span><MessageCircle size={26} /></span><h2>Escolha uma conversa</h2><p>Selecione alguém na caixa de entrada para ver o histórico e continuar o atendimento.</p></div>}
      </section>
        {active && <aside className="crm-details"><div className="crm-details-top"><h2>Detalhes do contato</h2></div><div className="crm-profile"><span className="crm-avatar profile-avatar">{initials(active.nome, active.telefone)}</span><h3>{displayName(active.nome, active.telefone)}</h3><p>{active.telefone}</p>{whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer"><MessageCircle size={15} /> Abrir no WhatsApp</a>}</div><div className="crm-detail-section"><h3>Informações</h3><div className="crm-detail-row"><span>Canal</span><strong><i className="crm-channel-dot" /> WhatsApp</strong></div><div className="crm-detail-row"><span>Unidade</span><strong>{active.unidade || "—"}</strong></div><div className="crm-detail-row"><span>Última mensagem</span><strong>{fullDate(active.atualizadoEm) || "—"}</strong></div><div className="crm-detail-row"><span>Atendimento</span><strong>{ownerName(active.responsavel)}</strong></div></div><div className="crm-detail-section crm-activity"><h3>Atividade recente</h3><div><span className="crm-activity-dot" /><p><strong>Conversa recebida</strong><small>{fullDate(active.atualizadoEm)}</small></p></div></div><button className="crm-add-note" onClick={() => setNoteMode((open) => !open)}><Plus size={15} /> Adicionar nota interna</button></aside>}
    </section>
    </>}
    <div className="crm-privacy"><span><Check size={12} /></span> Acesso restrito à equipe União Farma · dados tratados conforme a LGPD</div>
  </main>;
}
