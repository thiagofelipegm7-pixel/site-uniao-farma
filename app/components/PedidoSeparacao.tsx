"use client";

import { useEffect, useState } from "react";
import { gerarHtmlEtiquetaSacola, ROTULO_PAGAMENTO, type AlertasFarmacia, type FormaPagamentoEtiqueta, type OpcoesEtiqueta } from "../expedicao";
import "./pedido-separacao.css";

type EstadoItem = "pendente" | "separado" | "indisponivel" | "substituido";
type Etapa = "pendente" | "separando" | "aguardando_cliente" | "pronto" | "em_entrega" | "aguardando_retirada" | "entregue" | "retirado";
type Item = { estado: EstadoItem; nota: string };
type Logistica = { etapa: Etapa; itens: Item[]; responsavel: string; atualizadoEm: string | null; historico: Array<{ etapa: string; em: string; por: string }> };
type EtapaEscolha = Etapa;

const ROTULO_ETAPA: Record<Etapa, string> = {
  pendente: "Aguardando separação",
  separando: "Em separação",
  aguardando_cliente: "Aguardando resposta do cliente",
  pronto: "Pronto",
  em_entrega: "Saiu para entrega",
  aguardando_retirada: "Aguardando retirada",
  entregue: "Entregue",
  retirado: "Retirado no balcão",
};
const ROTULO_ITEM: Record<EstadoItem, string> = {
  pendente: "A separar",
  separado: "Separado",
  indisponivel: "Em falta",
  substituido: "Substituído",
};
const TRANSICOES: Record<Etapa, Etapa[]> = {
  pendente: ["pendente", "separando", "pronto"],
  separando: ["pendente", "separando", "aguardando_cliente", "pronto"],
  aguardando_cliente: ["aguardando_cliente", "separando"],
  pronto: ["pronto", "separando", "em_entrega", "aguardando_retirada"],
  em_entrega: ["em_entrega", "entregue"],
  aguardando_retirada: ["aguardando_retirada", "retirado"],
  entregue: ["entregue"],
  retirado: ["retirado"],
};

const CHAVE_RESPONSAVEL = "uf_separacao_responsavel";

function etapaAtual(logistica: Logistica): Etapa {
  return ROTULO_ETAPA[logistica.etapa] ? logistica.etapa : "pendente";
}

export default function PedidoSeparacao({
  id,
  pedidoEditadoEm,
  codigo,
  unidade,
  modo,
  totalCentavos,
  criadoEm,
  linkRetiradaPronta,
  linkSaiuEntrega,
  alertasFarmacia,
  itensPedido,
  logistica,
  somenteLeitura = false,
  onSalvo,
}: {
  id: string;
  pedidoEditadoEm?: string | null;
  codigo: string;
  unidade: string;
  modo: "retirar" | "casa";
  totalCentavos: number;
  criadoEm: string;
  linkRetiradaPronta?: string | null;
  linkSaiuEntrega?: string | null;
  alertasFarmacia?: AlertasFarmacia;
  itensPedido: Array<{ nome: string; quantidade: number }>;
  logistica: Logistica;
  somenteLeitura?: boolean;
  onSalvo: () => void | Promise<void>;
}) {
  const [etapa, setEtapa] = useState<Etapa>(etapaAtual(logistica));
  const [itens, setItens] = useState<Item[]>(logistica.itens);
  const [responsavel, setResponsavel] = useState(logistica.responsavel);
  const [dirty, setDirty] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [etiquetaAberta, setEtiquetaAberta] = useState(false);
  const [opcoesEtiqueta, setOpcoesEtiqueta] = useState<OpcoesEtiqueta>({
    maquininha: false,
    troco: false,
    receita: Boolean(alertasFarmacia?.receita),
    geladeira: Boolean(alertasFarmacia?.geladeira),
    observacao: "",
    pagamento: "",
  });

  useEffect(() => {
    if (dirty) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- rehidrata o cartão quando outra pessoa atualizou a fila
    setEtapa(etapaAtual(logistica));
    setItens(logistica.itens);
    if (logistica.responsavel) {
      setResponsavel(logistica.responsavel);
    } else {
      try {
        const salvo = window.localStorage.getItem(CHAVE_RESPONSAVEL) ?? "";
        if (salvo) setResponsavel(salvo);
      } catch { /* localStorage indisponível */ }
    }
  }, [dirty, logistica]);

  const transicoes = TRANSICOES[etapa].filter((proxima) =>
    proxima !== "em_entrega" && proxima !== "entregue" ? proxima !== "aguardando_retirada" || modo === "retirar" : modo === "casa",
  ).filter((proxima) => proxima !== "em_entrega" || modo === "casa");
  const faltaDeItem = itens.some((item) => item.estado === "indisponivel");
  const temPendente = itens.some((item) => item.estado === "pendente");
  const totalSeparado = itens.filter((item) => item.estado === "separado" || item.estado === "substituido").length;
  const completo = totalSeparado === itens.length;

  function marcarTodosSeparados() {
    const proximos = itens.map((item) => (item.estado === "pendente" ? { ...item, estado: "separado" as const } : item));
    setItens(proximos);
    if (!proximos.some((item) => item.estado === "indisponivel")) {
      setEtapa("pronto");
    }
    setDirty(true);
  }

  function imprimirEtiqueta() {
    const html = gerarHtmlEtiquetaSacola({
      codigo,
      unidade,
      modo,
      criadoEm,
      totalCentavos,
      responsavel,
      itens: itensPedido.map((p, i) => ({
        nome: p.nome,
        quantidade: p.quantidade,
        estado: itens[i]?.estado ?? "pendente",
        nota: itens[i]?.nota ?? "",
      })),
      opcoes: { ...opcoesEtiqueta, maquininha: opcoesEtiqueta.pagamento === "maquininha" },
    });
    const popup = window.open("", "_blank", "width=420,height=680");
    if (popup) {
      popup.document.open();
      popup.document.write(html);
      popup.document.close();
      popup.focus();
      window.setTimeout(() => popup.print(), 150);
      return;
    }
    // Fallback via iframe oculto caso pop-up esteja bloqueado no navegador
    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      window.setTimeout(() => {
        frame.contentWindow?.focus();
        frame.contentWindow?.print();
        window.setTimeout(() => frame.remove(), 1000);
      }, 150);
    }
  }

  async function salvar() {
    setErro("");
    setMensagem("");
    setSalvando(true);
    try {
      const resposta = await fetch("/api/interno/logistica", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, pedidoEditadoEm, etapa, itens, responsavel, atualizadoEm: logistica.atualizadoEm }),
      });
      const dados = await resposta.json() as { ok?: boolean; erro?: string };
      if (!resposta.ok || !dados.ok) {
        const mensagens: Record<string, string> = {
          informe_falta: "Descreva a falta ou qual item foi oferecido como substituto.",
          separacao_incompleta: "Marque todos os itens como separados ou substituídos antes de indicar que o pedido está pronto.",
          limpe_separacao: "Para voltar à fila de separação, reabra os itens e marque todos como A separar.",
          sem_item_indisponivel: "Marque o item em falta antes de aguardar uma resposta do cliente.",
          pedido_alterado: "Outra pessoa atualizou este pedido. Atualize a tela antes de salvar novamente.",
          etapa_invalida: "Essa etapa não é válida para o andamento atual do pedido.",
          pedido_encerrado: "Este pedido já foi encerrado e não aceita alterações logísticas.",
          itens_alterados: "Os itens do pedido mudaram. Atualize a tela antes de continuar a separação.",
        };
        throw new Error(mensagens[dados.erro ?? ""] ?? "Não foi possível salvar a separação. Confira a conexão e tente novamente.");
      }
      try {
        window.localStorage.setItem(CHAVE_RESPONSAVEL, responsavel.trim());
      } catch { /* localStorage indisponível */ }
      setDirty(false);
      setMensagem("Separação atualizada.");
      await onSalvo();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível salvar a separação.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <section className="pedido-separacao" aria-labelledby={`separacao-${id}`}>
      <div className="pedido-separacao-topo">
        <div>
          <h3 id={`separacao-${id}`}>Separação e entrega · #{codigo}</h3>
          <p>Confira cada item na prateleira antes de avançar. Uma falta precisa ser resolvida com o cliente.</p>
        </div>
        <div className="pedido-separacao-topo-acoes">
          {/* Sempre presente (desativado quando não há pendência), para todos os cards terem a mesma altura e alinhamento. */}
          {!somenteLeitura ? (
            <button
              type="button"
              className="pedido-separar-tudo"
              disabled={salvando || !temPendente}
              onClick={marcarTodosSeparados}
            >
              Marcar todos como separados
            </button>
          ) : null}
          <span className={`pedido-etapa pedido-etapa-${etapa}`}>{ROTULO_ETAPA[etapa]}</span>
        </div>
      </div>

      <div className="pedido-expedicao-barra">
        <button
          type="button"
          className="pedido-expedicao-btn"
          aria-expanded={etiquetaAberta}
          onClick={() => setEtiquetaAberta((atual) => !atual)}
        >
          {etiquetaAberta ? "Fechar etiqueta" : "Etiqueta da sacola"}
        </button>
        {modo === "casa" && ["pronto", "em_entrega"].includes(logistica.etapa) ? (
          <a className="pedido-expedicao-link" href={`/interno/entregas?pv=${encodeURIComponent(id)}`}>
            Chamar entregador →
          </a>
        ) : null}
        {modo === "casa" && ["pronto", "em_entrega"].includes(logistica.etapa) && linkSaiuEntrega ? (
          <a className="pedido-expedicao-link pedido-expedicao-whats" href={linkSaiuEntrega} target="_blank" rel="noopener noreferrer">
            Avisar saída (WhatsApp)
          </a>
        ) : null}
        {modo === "retirar" && ["pronto", "aguardando_retirada"].includes(logistica.etapa) && linkRetiradaPronta ? (
          <a className="pedido-expedicao-link pedido-expedicao-whats" href={linkRetiradaPronta} target="_blank" rel="noopener noreferrer">
            Avisar cliente (WhatsApp)
          </a>
        ) : null}
      </div>
      {etiquetaAberta ? (
        <div className="pedido-etiqueta-painel">
          <p className="pedido-etiqueta-titulo">Alertas da sacola (opcional)</p>
          <label className="pedido-etiqueta-obs">
            <span>Forma de pagamento</span>
            <select value={opcoesEtiqueta.pagamento} onChange={(e) => setOpcoesEtiqueta((o) => ({ ...o, pagamento: e.target.value as FormaPagamentoEtiqueta }))}>
              <option value="" disabled hidden></option>
              {(Object.keys(ROTULO_PAGAMENTO) as Array<Exclude<FormaPagamentoEtiqueta, "">>).map((valor) => <option key={valor} value={valor}>{ROTULO_PAGAMENTO[valor]}</option>)}
            </select>
          </label>
          <div className="pedido-etiqueta-opcoes">
            <label><input type="checkbox" checked={opcoesEtiqueta.troco} onChange={(e) => setOpcoesEtiqueta((o) => ({ ...o, troco: e.target.checked }))} /> Levar troco</label>
            <label><input type="checkbox" checked={opcoesEtiqueta.receita} onChange={(e) => setOpcoesEtiqueta((o) => ({ ...o, receita: e.target.checked }))} /> Recolher receita</label>
            <label><input type="checkbox" checked={opcoesEtiqueta.geladeira} onChange={(e) => setOpcoesEtiqueta((o) => ({ ...o, geladeira: e.target.checked }))} /> Geladeira / Termolábil</label>
          </div>
          <label className="pedido-etiqueta-obs">
            <span>Observação rápida na etiqueta</span>
            <input
              maxLength={160}
              value={opcoesEtiqueta.observacao}
              onChange={(e) => setOpcoesEtiqueta((o) => ({ ...o, observacao: e.target.value }))}
              placeholder="Ex.: Troco para R$ 100 · portão azul"
            />
          </label>
          <button type="button" className="pedido-etiqueta-imprimir" onClick={imprimirEtiqueta}>
            Imprimir etiqueta (80mm / A4)
          </button>
        </div>
      ) : null}

      <ol className="pedido-separacao-itens">
        {itensPedido.map((produto, indice) => {
          const item = itens[indice] ?? { estado: "pendente" as const, nota: "" };
          return <li key={`${produto.nome}-${indice}`}>
            <span className="pedido-produto"><strong>{produto.quantidade}× {produto.nome}</strong></span>
            {!somenteLeitura ? <div className="pedido-item-acoes" role="group" aria-label={`Situação de ${produto.nome}`}>
              {([
                ["separado", "Marcar separado", "Separado ✓", `Marcar separado: ${produto.nome}`],
                ["indisponivel", "Em falta", "Em falta ✓", `Em falta: ${produto.nome}`],
                ["substituido", "Substituído", "Substituído ✓", `Substituído: ${produto.nome}`],
              ] as const).map(([alvo, rotulo, rotuloAtivo, nomeAcessivel]) => <button
                key={alvo}
                type="button"
                className="pedido-item-marcar"
                aria-pressed={item.estado === alvo}
                aria-label={nomeAcessivel}
                disabled={salvando}
                onClick={() => {
                  const estado: EstadoItem = item.estado === alvo ? "pendente" : alvo;
                  setItens((atuais) => atuais.map((atual, i) => i === indice ? { ...atual, estado } : atual));
                  setDirty(true);
                }}
              >
                {item.estado === alvo ? rotuloAtivo : rotulo}
              </button>)}
            </div> : null}
            {somenteLeitura ? <span className="pedido-item-estado-texto">{ROTULO_ITEM[item.estado]}</span> : null}
            {!somenteLeitura && (item.estado === "indisponivel" || item.estado === "substituido") ? <label className="pedido-item-nota"><span>{item.estado === "substituido" ? "Qual item foi oferecido?" : "Qual o motivo ou alternativa?"}</span>
              <input maxLength={160} value={item.nota} disabled={salvando} onChange={(event) => {
                setItens((atuais) => atuais.map((atual, i) => i === indice ? { ...atual, nota: event.target.value } : atual));
                setDirty(true);
              }} placeholder="Registre a informação para a equipe" />
            </label> : null}
          </li>;
        })}
      </ol>

      {faltaDeItem ? <p className="pedido-separacao-aviso">Há item em falta. Aguarde a decisão do cliente antes de marcar o pedido como pronto.</p> : null}
      {itens.some((item) => item.estado === "substituido") ? <p className="pedido-separacao-aviso">Marque um item como substituído somente após o cliente aceitar. Registre qual produto será colocado.</p> : null}
      <div className="pedido-separacao-controles">
        {!somenteLeitura ? <>
          <p className="pedido-progresso" aria-live="polite">{totalSeparado} de {itens.length} itens separados</p>
          <label>Responsável pela separação
            <input minLength={2} maxLength={40} value={responsavel} disabled={salvando} onChange={(event) => { setResponsavel(event.target.value); setDirty(true); }} placeholder="Nome de quem está separando" />
          </label>
          <label>Próxima etapa
            <select value={etapa} disabled={salvando} onChange={(event) => { setEtapa(event.target.value as EtapaEscolha); setDirty(true); }}>
              {transicoes.map((valor) => <option key={valor} value={valor}>{ROTULO_ETAPA[valor]}</option>)}
            </select>
          </label>
          {etapa === "pronto" && !completo ? <p className="pedido-separacao-aviso">Ainda faltam {itens.length - totalSeparado} item(ns) para conferir.</p> : null}
          <button type="button" onClick={() => void salvar()} disabled={salvando || !dirty || responsavel.trim().length < 2}>
            {salvando ? "Salvando…" : "Salvar separação"}
          </button>
        </> : <p>Esta etapa está encerrada. Se o pedido já foi entregue ou retirado, registre também a venda como concluída na aba Pré-vendas.</p>}
      </div>
      {erro ? <p className="pedido-separacao-erro" role="alert">{erro}</p> : null}
      {mensagem ? <p role="status">{mensagem}</p> : null}
      {logistica.historico.length ? <details className="pedido-separacao-historico">
        <summary>Histórico da separação</summary>
        <ul>{logistica.historico.slice().reverse().map((evento, i) => <li key={`${evento.em}-${i}`}>{ROTULO_ETAPA[evento.etapa as Etapa] ?? evento.etapa} · {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(evento.em))} · {evento.por}</li>)}</ul>
      </details> : null}
    </section>
  );
}
