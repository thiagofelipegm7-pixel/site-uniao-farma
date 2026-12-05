"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { classificarSla, filtrarFilaExpedicao, type FiltroEtapaExpedicao, type FiltroModoExpedicao } from "../expedicao";
import type { PreVendaOperacional } from "./PreVendasPainel";
import PedidoSeparacao from "./PedidoSeparacao";
import "./pre-vendas.css";
import "./pedido-separacao.css";

const ROTULO: Record<string, string> = {
  pendente: "Aguardando separação",
  separando: "Em separação",
  aguardando_cliente: "Aguardando cliente",
  pronto: "Pronto",
  em_entrega: "Saiu para entrega",
  aguardando_retirada: "Aguardando retirada",
  entregue: "Entregue",
  retirado: "Retirado",
};
const UNIDADE: Record<string, string> = { fatima: "Nossa Senhora de Fátima", nacoes: "Nações Unidas", itacolomi: "Itacolomi" };

const dataHora = (texto: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(texto));

export default function PainelSeparacaoFila({ pedidoId, linkInvalido }: {
  pedidoId?: string | null;
  linkInvalido?: boolean;
} = {}) {
  const pedidoDireto = Boolean(pedidoId || linkInvalido);
  const router = useRouter();
  const [pedidos, setPedidos] = useState<PreVendaOperacional[]>([]);
  const [busca, setBusca] = useState("");
  const [filtroEtapa, setFiltroEtapa] = useState<FiltroEtapaExpedicao>("todas");
  const [filtroModo, setFiltroModo] = useState<FiltroModoExpedicao>("todos");
  const [pagina, setPagina] = useState(1);
  const [agora, setAgora] = useState(0);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const tamanhoPagina = 25;

  const carregar = useCallback(async () => {
    if (linkInvalido) return;
    try {
      const url = pedidoId ? `/api/interno/pre-vendas?${new URLSearchParams({ pedido: pedidoId })}` : "/api/interno/pre-vendas";
      const resposta = await fetch(url, { cache: "no-store" });
      if (resposta.redirected || (resposta.headers.get("content-type") ?? "").includes("text/html")) {
        router.push(`/interno/entrar?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const dados = await resposta.json() as { ok?: boolean; erro?: string; preVendas?: PreVendaOperacional[] };
      if (!resposta.ok || !dados.ok) throw new Error(dados.erro ?? "Não foi possível carregar a fila.");
      const pedidosCarregados = Array.isArray(dados.preVendas) ? dados.preVendas : [];
      setPedidos(pedidoId ? pedidosCarregados.filter((p) => p.id === pedidoId) : pedidosCarregados);
      setAgora(Date.now());
      setErro("");
    } catch {
      setErro("Não foi possível carregar a fila de separação. Confira a conexão e tente atualizar.");
    } finally {
      setCarregando(false);
    }
  }, [linkInvalido, pedidoId, router]);

  useEffect(() => {
    if (linkInvalido) return;
    const inicio = window.setTimeout(() => void carregar(), 0);
    const intervalo = window.setInterval(() => void carregar(), 60_000);
    return () => { window.clearTimeout(inicio); window.clearInterval(intervalo); };
  }, [carregar, linkInvalido]);

  const abertos = useMemo(() => pedidos
    .filter((p) => p.status !== "cancelada" && p.logistica.etapa !== "entregue" && p.logistica.etapa !== "retirado")
    .sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm)), [pedidos]);
  const filtrados = useMemo(
    () => pedidoDireto ? abertos : filtrarFilaExpedicao(abertos, { etapa: filtroEtapa, modo: filtroModo, busca }),
    [abertos, filtroEtapa, filtroModo, busca, pedidoDireto],
  );
  const paginaAtual = filtrados.slice((pagina - 1) * tamanhoPagina, pagina * tamanhoPagina);
  const contagem = (etapas: string[]) => abertos.filter((p) => etapas.includes(p.logistica.etapa)).length;
  const paginas = Math.max(1, Math.ceil(filtrados.length / tamanhoPagina));
  const chipsEtapa: Array<{ id: FiltroEtapaExpedicao; rotulo: string; total: number }> = [
    { id: "todas", rotulo: "Todos", total: abertos.length },
    { id: "pendente", rotulo: "Aguardando", total: contagem(["pendente"]) },
    { id: "separando", rotulo: "Em separação", total: contagem(["separando"]) },
    { id: "aguardando_cliente", rotulo: "Aguardando cliente", total: contagem(["aguardando_cliente"]) },
    { id: "pronto", rotulo: "Prontos", total: contagem(["pronto"]) },
    { id: "saida", rotulo: "Em saída", total: contagem(["em_entrega", "aguardando_retirada"]) },
  ];

  return <div className="pvendas-pagina">
    <header className="pvendas-cabeca">
      <div>
        <p className="pvendas-eyebrow">Área da equipe · Operação</p>
        <h1>Separação e expedição</h1>
        <p className="pvendas-lead">Confira os itens, imprima a etiqueta da sacola e acompanhe o pedido até a entrega ou retirada. Os mais antigos ficam primeiro.</p>
      </div>
      <div className="fila-acoes-cabeca">
        {pedidoDireto
          ? <a className="pvendas-atualizar fila-link-entregas" href="/interno/separacao">Abrir fila completa</a>
          : <a className="pvendas-atualizar fila-link-entregas" href="/interno/entregas">Ir para Entregas →</a>}
        {!linkInvalido && <button className="pvendas-atualizar" type="button" onClick={() => void carregar()} disabled={carregando}>{pedidoDireto ? "Atualizar pedido" : "Atualizar fila"}</button>}
      </div>
    </header>
    {erro ? <p className="pvendas-erro" role="alert">{erro}</p> : null}
    {!pedidoDireto && <section className="pvendas-indicadores" aria-label="Resumo da operação">
      <article><span>Aguardando entrega ou retirada</span><strong>{abertos.length}</strong><small>mais antigos aparecem primeiro</small></article>
      <article><span>Aguardando separação</span><strong>{contagem(["pendente"])}</strong><small>mais antigos aparecem primeiro</small></article>
      <article><span>Precisam de retorno</span><strong>{contagem(["aguardando_cliente"])}</strong><small>há item em falta aguardando cliente</small></article>
      <article><span>Prontos p/ despacho</span><strong>{contagem(["pronto"])}</strong><small>aguardando motoboy ou balcão</small></article>
    </section>}
    <section className="pvendas-lista" aria-labelledby="fila-separacao-titulo">
      {pedidoDireto ? <div className="pvendas-filtros">
        <h2 id="fila-separacao-titulo">Pedido vinculado no CRM</h2>
        <p>A conversa fica na aba anterior. Registre a decisão nos itens e salve a separação aqui.</p>
      </div> : <>
      <div className="pvendas-filtros">
        <h2 id="fila-separacao-titulo">Fila de trabalho</h2>
        <label className="pvendas-busca"><span className="pvendas-sr">Buscar por código ou produto</span><input type="search" value={busca} onChange={(event) => { setBusca(event.target.value); setPagina(1); }} placeholder="Código ou produto" /></label>
        <div className="fila-filtros-modo" role="group" aria-label="Filtrar por tipo de entrega">
          {(
            [
              { id: "todos", rotulo: "Todos" },
              { id: "casa", rotulo: "Entrega" },
              { id: "retirar", rotulo: "Retirada" },
            ] as const
          ).map((opcao) => (
            <button
              key={opcao.id}
              type="button"
              className={filtroModo === opcao.id ? "fila-chip is-ativo" : "fila-chip"}
              aria-pressed={filtroModo === opcao.id}
              onClick={() => { setFiltroModo(opcao.id); setPagina(1); }}
            >
              {opcao.rotulo}
            </button>
          ))}
        </div>
        <span className="fila-separacao-contagem">{filtrados.length} pedidos</span>
      </div>
      <div className="fila-filtros-etapa" role="group" aria-label="Filtrar por etapa da separação">
        {chipsEtapa.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={filtroEtapa === chip.id ? "fila-chip is-ativo" : "fila-chip"}
            aria-pressed={filtroEtapa === chip.id}
            onClick={() => { setFiltroEtapa(chip.id); setPagina(1); }}
          >
            {chip.rotulo} ({chip.total})
          </button>
        ))}
      </div>
      </>}
      {linkInvalido ? <p className="pvendas-vazio" role="status">Link de pedido inválido.</p>
        : carregando ? <p className="pvendas-vazio">{pedidoDireto ? "Carregando pedido…" : "Carregando pedidos…"}</p>
        : pedidoDireto && filtrados.length === 0 ? <p className="pvendas-vazio" role="status">{erro ? "Não foi possível abrir o pedido." : "Pedido não encontrado ou já encerrado na separação."}</p>
        : filtrados.length === 0 ? (
        <div className="pvendas-vazio"><strong>{abertos.length ? "Nenhum pedido corresponde ao filtro." : "Nenhum pedido aguardando entrega ou retirada."}</strong><span>{abertos.length ? "Troque a etapa, o modo ou busque por outro código." : "As cestas abertas e as vendas concluídas que ainda aguardam separação aparecem nesta fila."}</span></div>
      ) : <div className="pvendas-cartoes">
        {paginaAtual.map((pedido) => {
          const sla = agora > 0 ? classificarSla(pedido.criadoEm, agora) : { minutos: 0, nivel: "normal" as const };
          return <article className="pvenda-card" key={pedido.id}>
            <header className="pvenda-topo">
              <div>
                <span className="pvenda-codigo">#{pedido.codigo}</span>
                <time dateTime={pedido.criadoEm}>{dataHora(pedido.criadoEm)}{agora > 0 ? ` · há ${sla.minutos} min` : ""}</time>
              </div>
              <div className="pvenda-topo-selos">
                {pedido.alertasFarmacia?.receita ? <span className="pvenda-alerta pvenda-alerta-receita">Receita / Controlado</span> : null}
                {pedido.alertasFarmacia?.geladeira ? <span className="pvenda-alerta pvenda-alerta-geladeira">Geladeira / Termolábil</span> : null}
                {agora > 0 && sla.nivel !== "normal" ? (
                  <span className={`pvenda-sla pvenda-sla-${sla.nivel}`}>
                    {sla.nivel === "atrasado" ? `Atrasado (${sla.minutos}m)` : `Atenção (${sla.minutos}m)`}
                  </span>
                ) : null}
                <span className={`pvenda-status pvenda-status-${pedido.status}`}>{pedido.status === "concluida" ? "Venda concluída" : pedido.status === "atendimento" ? "Em atendimento" : "Nova"}</span>
              </div>
            </header>
            <p className="pvenda-loja">{UNIDADE[pedido.unidade] ?? pedido.unidade} <span>·</span> {pedido.modo === "casa" ? "Entrega" : "Retirada"} <span>·</span> {pedido.status === "concluida" ? "Venda concluída" : pedido.status === "atendimento" ? "Em atendimento" : "Nova"} <span>·</span> {ROTULO[pedido.logistica.etapa] ?? "Aguardando separação"}</p>
            <ul className="pvenda-itens">
              {pedido.itens.map((item, indice) => <li key={`${item.nome}-${indice}`}><span>{item.quantidade}× {item.nome}</span></li>)}
            </ul>
            <PedidoSeparacao
              id={pedido.id}
              pedidoEditadoEm={pedido.editadoEm}
              codigo={pedido.codigo}
              unidade={pedido.unidade}
              modo={pedido.modo}
              totalCentavos={pedido.totalCentavos}
              criadoEm={pedido.criadoEm}
              linkRetiradaPronta={pedido.linkRetiradaPronta}
              linkSaiuEntrega={pedido.linkSaiuEntrega}
              alertasFarmacia={pedido.alertasFarmacia}
              itensPedido={pedido.itens}
              logistica={pedido.logistica}
              onSalvo={carregar}
            />
          </article>;
        })}
      </div>}
      {paginas > 1 ? <nav className="fila-separacao-paginacao" aria-label="Páginas da fila">
        <button type="button" disabled={pagina <= 1} onClick={() => setPagina((atual) => Math.max(1, atual - 1))}>Anterior</button>
        <span>Página {pagina} de {paginas}</span>
        <button type="button" disabled={pagina >= paginas} onClick={() => setPagina((atual) => Math.min(paginas, atual + 1))}>Próxima</button>
      </nav> : null}
    </section>
  </div>;
}
