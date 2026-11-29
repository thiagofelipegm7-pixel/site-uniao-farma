"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, Clock3, Pencil, Save, Search, UsersRound } from "lucide-react";

type View = "clientes" | "indicadores" | "auditoria" | "respostas";
type Cliente = { id: string; conversaId: string | null; nome: string; telefone: string; unidade: string; observacoes: string; atualizadoEm: string };
type Resposta = { id: string; titulo: string; texto: string };
type Props = { view: View; podeGerenciar: boolean; query: string; onQuery: (value: string) => void; onOpenConversation: (id: string) => void };

const UNIDADES = [{ id: "nacoes", nome: "Nações Unidas" }, { id: "fatima", nome: "Nossa Senhora de Fátima" }, { id: "itacolomi", nome: "Itacolomi" }];
const nomeUnidade = (id: string) => UNIDADES.find((item) => item.id === id)?.nome ?? id;

export default function CrmGestao({ view, podeGerenciar, query, onQuery, onOpenConversation }: Props) {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [respostas, setRespostas] = useState<Resposta[]>([]);
  const [indicadores, setIndicadores] = useState<{ conversas: number; recebidas: number; respondidas: number; encerradas: number; segundosAteResposta: number; dias: number } | null>(null);
  const [auditoria, setAuditoria] = useState<Array<{ entidadeId: string; acao: string; operador: string; criadaEm: string }>>([]);
  const [days, setDays] = useState(7);
  const [form, setForm] = useState({ id: "", conversaId: "", nome: "", telefone: "", unidade: "nacoes", observacoes: "" });
  const [respostaForm, setRespostaForm] = useState({ id: "", titulo: "", texto: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      if (view === "clientes") {
        const response = await fetch(`/api/interno/crm?recurso=clientes&q=${encodeURIComponent(query)}`, { cache: "no-store" });
        const data = await response.json(); if (!response.ok) throw new Error(data.erro || "Não foi possível carregar os contatos."); setClientes(data.clientes || []);
      } else if (view === "respostas") {
        const response = await fetch("/api/interno/crm?recurso=respostas", { cache: "no-store" });
        const data = await response.json(); if (!response.ok) throw new Error(data.erro || "Não foi possível carregar as respostas rápidas."); setRespostas(data.respostas || []);
      } else if (view === "indicadores") {
        const response = await fetch(`/api/interno/crm?recurso=indicadores&dias=${days}`, { cache: "no-store" });
        const data = await response.json(); if (!response.ok) throw new Error(data.erro || "Não foi possível carregar os indicadores."); setIndicadores(data.indicadores);
      } else if (view === "auditoria") {
        const response = await fetch("/api/interno/crm?recurso=auditoria", { cache: "no-store" });
        const data = await response.json(); if (!response.ok) throw new Error(data.erro || "Não foi possível carregar a auditoria."); setAuditoria(data.auditoria || []);
      }
      setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível carregar os dados."); }
  }, [days, query, view]);

  useEffect(() => { const timer = window.setTimeout(() => void load(), view === "clientes" ? 220 : 0); return () => window.clearTimeout(timer); }, [load, view]);

  const save = async (event: FormEvent, kind: "contato" | "resposta") => {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      const body = kind === "contato"
        ? { acao: "salvar_contato", contatoId: form.id || undefined, conversaId: form.conversaId || undefined, nome: form.nome, telefone: form.telefone, unidade: form.unidade, observacoes: form.observacoes }
        : { acao: "salvar_resposta", respostaId: respostaForm.id || respostaForm.titulo.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40), titulo: respostaForm.titulo, texto: respostaForm.texto };
      const response = await fetch("/api/interno/crm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json(); if (!response.ok) throw new Error(data.erro || "Não foi possível salvar.");
      setNotice(kind === "contato" ? "Contato salvo. O CRM vai reconhecer esse número nos próximos atendimentos." : "Resposta rápida salva.");
      if (kind === "contato") setForm({ id: "", conversaId: "", nome: "", telefone: "", unidade: "nacoes", observacoes: "" });
      else setRespostaForm({ id: "", titulo: "", texto: "" });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); }
    finally { setBusy(false); }
  };

  const phone = form.telefone.replace(/\D/g, "");
  const duplicate = phone.length >= 10 && clientes.find((item) => item.unidade === form.unidade && item.telefone.replace(/\D/g, "") === phone && item.id !== form.id);
  const card = (label: string, value: string | number, hint: string) => <article className="crm-manage-kpi" key={label}><span>{label}</span><strong>{value}</strong><small>{hint}</small></article>;

  return <section className="crm-manage" aria-label="Gestão do CRM">
    {error && <p className="crm-manage-error" role="alert">{error}</p>}{notice && <p className="crm-manage-notice" role="status">{notice}</p>}
    {view === "clientes" && <>
      <div className="crm-manage-heading"><div><h2>Clientes</h2><p>Cadastre contatos da equipe e anote preferências úteis ao atendimento.</p></div><label className="crm-search"><Search size={16} /><input type="search" placeholder="Buscar nome ou telefone" value={query} onChange={(event) => onQuery(event.target.value)} /></label></div>
      {podeGerenciar && <form className="crm-manage-form" onSubmit={(event) => void save(event, "contato")}>
        <h3>{form.id ? "Editar contato" : "Cadastro rápido"}</h3>
        <div className="crm-manage-fields"><label>Nome<input required minLength={2} maxLength={100} value={form.nome} onChange={(e) => setForm({ ...form, nome: e.target.value })} /></label><label>WhatsApp<input required inputMode="tel" minLength={10} maxLength={20} placeholder="5531999999999" value={form.telefone} onChange={(e) => setForm({ ...form, telefone: e.target.value })} /></label><label>Unidade<select value={form.unidade} onChange={(e) => setForm({ ...form, unidade: e.target.value })}>{UNIDADES.map((item) => <option key={item.id} value={item.id}>{item.nome}</option>)}</select></label><label className="wide">Observações<textarea maxLength={1000} rows={2} placeholder="Preferências de contato, entrega ou contexto do atendimento" value={form.observacoes} onChange={(e) => setForm({ ...form, observacoes: e.target.value })} /></label></div>
        {duplicate && <p className="crm-manage-warning">Este número já está cadastrado em {duplicate.nome}. <button type="button" onClick={() => setForm({ ...duplicate, conversaId: duplicate.conversaId || "" })}>Abrir cadastro</button></p>}
        <button type="submit" disabled={busy || Boolean(duplicate)}><Save size={15} /> Salvar contato</button>
      </form>}
      <div className="crm-contact-list">{clientes.map((client) => <article key={client.id} className="crm-contact-card"><div><strong>{client.nome}</strong><span>{client.telefone} · {nomeUnidade(client.unidade)}</span>{client.observacoes && <p>{client.observacoes}</p>}</div><div className="crm-contact-card-actions">{podeGerenciar && <button type="button" onClick={() => setForm({ ...client, conversaId: client.conversaId || "" })}><Pencil size={14} /> Editar</button>}<button type="button" onClick={() => onOpenConversation(client.telefone)} title="Localizar conversa deste contato"><ArrowUpRight size={14} /> Conversa</button></div></article>)}{!clientes.length && <div className="crm-manage-empty"><UsersRound size={20} />Nenhum contato cadastrado ainda.</div>}</div>
    </>}
    {view === "respostas" && <>
      <div className="crm-manage-heading"><div><h2>Respostas rápidas</h2><p>Revise e edite os textos usados pela equipe. O atendente sempre confere antes de enviar.</p></div></div>
      {podeGerenciar && <form className="crm-manage-form" onSubmit={(event) => void save(event, "resposta")}><h3>{respostaForm.id ? "Editar resposta" : "Nova resposta"}</h3><div className="crm-manage-fields"><label>Título<input required maxLength={60} value={respostaForm.titulo} onChange={(e) => setRespostaForm({ ...respostaForm, titulo: e.target.value })} /></label><label className="wide">Mensagem<textarea required maxLength={1000} rows={3} value={respostaForm.texto} onChange={(e) => setRespostaForm({ ...respostaForm, texto: e.target.value })} /></label></div><button type="submit" disabled={busy}><Save size={15} /> Salvar resposta</button></form>}
      <div className="crm-reply-list">{respostas.map((reply) => <article key={reply.id}><div><strong>{reply.titulo}</strong><p>{reply.texto}</p></div>{podeGerenciar && <button type="button" onClick={() => setRespostaForm(reply)}><Pencil size={14} /> Editar</button>}</article>)}</div>
    </>}
    {view === "indicadores" && <><div className="crm-manage-heading"><div><h2>Desempenho da equipe</h2><p>Indicadores agregados das conversas, sem expor o conteúdo das mensagens.</p></div><select aria-label="Período dos indicadores" value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Últimos 7 dias</option><option value={30}>Últimos 30 dias</option></select></div>{indicadores && <div className="crm-manage-kpis">{card("Conversas movimentadas", indicadores.conversas, `últimos ${days} dias`)}{card("Mensagens recebidas", indicadores.recebidas, "de clientes")}{card("Mensagens respondidas", indicadores.respondidas, "pela equipe")}{card("Atendimentos encerrados", indicadores.encerradas, "concluídos")}{card("Tempo médio até responder", `${Math.floor(indicadores.segundosAteResposta / 60)} min`, "para conversas com resposta")}</div>}<p className="crm-manage-footnote"><Clock3 size={14} /> O tempo médio considera a primeira resposta registrada depois de cada mensagem recebida.</p></>}
    {view === "auditoria" && <><div className="crm-manage-heading"><div><h2>Auditoria</h2><p>Últimas alterações de status, responsabilidade, notas e pedidos no atendimento.</p></div></div><div className="crm-audit-list">{auditoria.map((entry, index) => <article key={`${entry.entidadeId}-${entry.criadaEm}-${index}`}><span>{new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(entry.criadaEm))}</span><strong>{entry.acao.replaceAll("_", " ")}</strong><small>{entry.operador} · {entry.entidadeId}</small></article>)}{!auditoria.length && <div className="crm-manage-empty">Nenhuma alteração registrada até agora.</div>}</div></>}
  </section>;
}
