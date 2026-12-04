"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { filtrarFilaExpedicao, type FiltroEtapaExpedicao } from "../expedicao";
import type { PreVendaOperacional } from "./PreVendasPainel";
import PedidoSeparacao from "./PedidoSeparacao";
import "./pre-vendas.css";
import "./pedido-separacao.css";

const ROTULO: Record<string, string> = {
  pendente: "Aguardando separação",
  separando: "Em separação",
  aguardando_cliente: "Aguardando pagamento",
  pronto: "Pronto",
  em_entrega: "Saiu para entrega",
  aguardando_retirada: "Aguardando retirada",
  entregue: "Entregue",
  retirado: "Retirado",
};
const UNIDADE: Record<string, string> = { fatima: "Nossa Senhora de Fátima", nacoes: "Nações Unidas", itacolomi: "Itacolomi" };

const dataHora = (texto: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(texto));

export default function PainelSeparacaoFila() {
  const router = useRouter();
  const [pedidos, setPedidos] = useState<PreVendaOperacional[]>([]);
  const [busca, setBusca] = useState("");
  const [filtroEtapa, setFiltroEtapa] = useState<FiltroEtapaExpedicao>("pendente");
  const [pagina, setPagina] = useState(1);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  // Uma ordem por vez: a fila já vem do pedido mais antigo para o mais novo.
  const tamanhoPagina = 1;

  const carregar = useCallback(async () => {
    try {
      const resposta = await fetch("/api/interno/pre-vendas", { cache: "no-store" });
      if (resposta.redirected || (resposta.headers.get("content-type") ?? "").includes("text/html")) {
        router.push(`/interno/entrar?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const dados = await resposta.json() as { ok?: boolean; erro?: string; preVendas?: PreVendaOperacional[] };
      if (!resposta.ok || !dados.ok) throw new Error(dados.erro ?? "Não foi possível carregar a fila.");
      setPedidos(Array.isArray(dados.preVendas) ? dados.preVendas : []);
      setErro("");
    } catch {
      setErro("Não foi possível carregar a fila de separação. Confira a conexão e tente atualizar.");
    } finally {
      setCarregando(false);
    }
  }, [router]);

  useEffect(() => {
    const inicio = window.setTimeout(() => void carregar(), 0);
    const intervalo = window.setInterval(() => void carregar(), 60_000);
    return () => { window.clearTimeout(inicio); window.clearInterval(intervalo); };
  }, [carregar]);

  const abertos = useMemo(() => pedidos
    .filter((p) => p.status !== "cancelada" && p.logistica.etapa !== "entregue" && p.logistica.etapa !== "retirado")
    .sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm)), [pedidos]);
  const filtrados = useMemo(
    () => filtrarFilaExpedicao(abertos, { etapa: filtroEtapa, modo: "todos", busca }),
    [abertos, filtroEtapa, busca],
  );
  const paginaAtual = filtrados.slice((pagina - 1) * tamanhoPagina, pagina * tamanhoPagina);
  const contagem = (etapas: string[]) => abertos.filter((p) => etapas.includes(p.logistica.etapa)).length;
  const paginas = Math.max(1, Math.ceil(filtrados.length / tamanhoPagina));
  const chipsEtapa: Array<{ id: FiltroEtapaExpedicao; rotulo: string; total: number }> = [
    { id: "pendente", rotulo: "Aguardando", total: contagem(["pendente"]) },
    { id: "separando", rotulo: "Em separação", total: contagem(["separando"]) },
    { id: "pronto", rotulo: "Prontos", total: contagem(["pronto"]) },
    { id: "saida", rotulo: "Em saída", total: contagem(["em_entrega", "aguardando_retirada"]) },
    { id: "aguardando_cliente", rotulo: "Aguardando pagamento", total: contagem(["aguardando_cliente"]) },
    { id: "todas", rotulo: "Todos", total: abertos.length },
  ];

  return <div className="pvendas-pagina">
    <header className="pvendas-cabeca">
      <div>
        <p className="pvendas-eyebrow">Área da equipe · Operação</p>
        <h1>Separação e expedição</h1>
      </div>
      <div className="fila-acoes-cabeca">
        <a className="pvendas-atualizar fila-link-entregas" href="/interno/entregas">Ir para Entregas →</a>
        <button className="pvendas-atualizar" type="button" onClick={() => void carregar()} disabled={carregando}>Atualizar fila</button>
      </div>
    </header>
    {erro ? <p className="pvendas-erro" role="alert">{erro}</p> : null}
    <section className="pvendas-lista" aria-labelledby="fila-separacao-titulo">
      <div className="pvendas-filtros">
        <h2 id="fila-separacao-titulo">Fila de trabalho</h2>
        <label className="pvendas-busca"><span className="pvendas-sr">Buscar por código ou produto</span><input type="search" value={busca} onChange={(event) => { setBusca(event.target.value); setPagina(1); }} placeholder="Código ou produto" /></label>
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
      {carregando ? <p className="pvendas-vazio">Carregando pedidos…</p> : filtrados.length === 0 ? (
        <div className="pvendas-vazio"><strong>{abertos.length ? "Nenhum pedido corresponde ao filtro." : "Nenhum pedido aguardando entrega ou retirada."}</strong><span>{abertos.length ? "Troque a etapa ou busque por outro código." : "As cestas abertas e as vendas concluídas que ainda aguardam separação aparecem nesta fila."}</span></div>
      ) : <div className="pvendas-cartoes">
        {paginaAtual.map((pedido) => {
          return <article className="pvenda-card" key={pedido.id}>
            <header className="pvenda-topo">
              <div>
                <span className="pvenda-codigo">#{pedido.codigo}</span>
                <time dateTime={pedido.criadoEm}>{dataHora(pedido.criadoEm)}</time>
              </div>
              <div className="pvenda-topo-selos">
                {pedido.alertasFarmacia?.receita ? <span className="pvenda-alerta pvenda-alerta-receita">Receita / Controlado</span> : null}
                {pedido.alertasFarmacia?.geladeira ? <span className="pvenda-alerta pvenda-alerta-geladeira">Geladeira / Termolábil</span> : null}
              </div>
            </header>
            <p className="pvenda-loja">{UNIDADE[pedido.unidade] ?? pedido.unidade} <span>·</span> {pedido.modo === "casa" ? "Entrega" : "Retirada"} <span>·</span> {ROTULO[pedido.logistica.etapa] ?? "Aguardando separação"}</p>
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
      {paginas > 1 ? <nav className="fila-separacao-paginacao" aria-label="Pedidos da fila, do mais antigo ao mais novo">
        <button type="button" disabled={pagina <= 1} onClick={() => setPagina((atual) => Math.max(1, atual - 1))}>Pedido anterior</button>
        <span>Pedido {pagina} de {paginas} · mais antigo primeiro</span>
        <button type="button" disabled={pagina >= paginas} onClick={() => setPagina((atual) => Math.min(paginas, atual + 1))}>Próximo pedido</button>
      </nav> : null}
    </section>
  </div>;
}
