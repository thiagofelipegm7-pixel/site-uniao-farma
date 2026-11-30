"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Alerta, TipoAlerta } from "../estoque-alertas";
import ReposicaoItem, { type ConfigReposicao } from "./ReposicaoItem";
import "../metrics-polish.css";
import "../catalogo-painel.css";
import "./estoque-logistica.css";

type Resposta = {
  ok: boolean;
  erro?: string;
  dia: string;
  geradoEm: string | null;
  contatoEm: string | null;
  diasRegistrados: number;
  semBanco: boolean;
  pc?: { idadeHoras: number | null; parado: boolean };
  totais: Record<TipoAlerta, number>;
  alertas: Alerta[];
  resumo: string;
};

const GRUPOS: Array<{ tipo: TipoAlerta; titulo: string; ajuda: string }> = [
  { tipo: "esgotado", titulo: "Acabou", ajuda: "Tinha estoque nas últimas semanas e agora está zerado." },
  { tipo: "acabando", titulo: "Vai acabar", ajuda: "No ritmo de venda atual, acaba em até 7 dias." },
  { tipo: "baixo", titulo: "Estoque baixo", ajuda: "De 1 a 5 unidades. É o mesmo limite do aviso \"Resta N\" do site." },
  { tipo: "parado", titulo: "Parado", ajuda: "Sem nenhuma venda há mais de 21 dias. Ordenado pelo valor parado." },
];

const TAMANHO_PAGINA = 30;
const DIAS_COBERTURA_OPCOES = [7, 14, 21, 30] as const;
const numero = (valor: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 }).format(valor);

function atualizarContagens(contagens: Record<TipoAlerta, number>, tipo: TipoAlerta, delta: number) {
  return { ...contagens, [tipo]: Math.max(0, contagens[tipo] + delta) };
}

export default function PainelEstoque() {
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [consultaEm, setConsultaEm] = useState(0);
  const [agora, setAgora] = useState(0);
  const [porGrupo, setPorGrupo] = useState<Record<TipoAlerta, number>>({ esgotado: TAMANHO_PAGINA, acabando: TAMANHO_PAGINA, baixo: TAMANHO_PAGINA, parado: TAMANHO_PAGINA });
  const [diasCobertura, setDiasCobertura] = useState<(typeof DIAS_COBERTURA_OPCOES)[number]>(14);
  const [mostrarReposicao, setMostrarReposicao] = useState(15);
  const [configReposicao, setConfigReposicao] = useState<Record<string, ConfigReposicao>>({});
  const [erroReposicao, setErroReposicao] = useState("");

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const [r, rc] = await Promise.all([
        fetch("/api/interno/estoque", { cache: "no-store" }),
        fetch("/api/interno/reposicao", { cache: "no-store" }).catch(() => null),
      ]);
      const j = (await r.json()) as Resposta;
      if (!r.ok || !j.ok) throw new Error(j.erro ?? "falha");
      setDados(j);
      setConsultaEm(Date.now());
      if (rc?.ok) {
        const reposicao = await rc.json() as { ok?: boolean; config?: Record<string, ConfigReposicao> };
        setConfigReposicao(reposicao.ok && reposicao.config ? reposicao.config : {});
        setErroReposicao(reposicao.ok ? "" : "Os parâmetros de compra não carregaram; usando valores padrão.");
      } else {
        setConfigReposicao({});
        setErroReposicao("Os parâmetros de compra não carregaram; usando valores padrão.");
      }
    } catch {
      setErro("Não consegui ler o estoque agora. O PC da loja ou o acesso aos dados pode estar parado.");
    }
  }, []);

  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const idadeBase = dados?.pc?.idadeHoras ?? null;
  const idadeEnvio = idadeBase === null ? null : idadeBase + Math.max(0, agora - consultaEm) / 3_600_000;
  const sincronizacaoAtrasada = idadeEnvio === null || idadeEnvio > 2;
  const listas = useMemo(() => {
    const resultado = Object.fromEntries(GRUPOS.map((g) => [g.tipo, [] as Alerta[]])) as Record<TipoAlerta, Alerta[]>;
    for (const alerta of dados?.alertas ?? []) {
      if (!termo || alerta.nome.toLocaleLowerCase("pt-BR").includes(termo) || alerta.chave.toLocaleLowerCase("pt-BR").includes(termo)) resultado[alerta.tipo].push(alerta);
    }
    return resultado;
  }, [dados?.alertas, termo]);

  const sugestoes = useMemo(() => (dados?.alertas ?? [])
    .flatMap((alerta) => {
      if (!alerta.vendaPorSemana || alerta.vendaPorSemana <= 0) return [];
      const config = configReposicao[alerta.chave];
      const prazoDias = config?.prazoDias ?? 7;
      const transito = config?.unidadesEmTransito ?? 0;
      const multiplo = config?.multiploCompra ?? 1;
      const alvo = Math.ceil((alerta.vendaPorSemana / 7) * (prazoDias + diasCobertura));
      const falta = Math.max(0, alvo - alerta.estoque - transito);
      const quantidade = Math.ceil(falta / multiplo) * multiplo;
      return quantidade ? [{ alerta, quantidade }] : [];
    })
    .sort((a, b) => (a.alerta.diasRestantes ?? Number.POSITIVE_INFINITY) - (b.alerta.diasRestantes ?? Number.POSITIVE_INFINITY)
      || (b.alerta.vendaPorSemana ?? 0) - (a.alerta.vendaPorSemana ?? 0)), [dados?.alertas, diasCobertura, configReposicao]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial do painel
    void carregar();
    const intervalo = window.setInterval(() => setAgora(Date.now()), 60_000);
    return () => window.clearInterval(intervalo);
  }, [carregar]);

  async function registrarHoje() {
    setAviso(null);
    const r = await fetch("/api/interno/estoque", { method: "POST" }).catch(() => null);
    setAviso(r?.ok ? "Estoque de hoje registrado." : "Não consegui registrar agora.");
    if (r?.ok) void carregar();
  }

  async function copiar() {
    if (!dados) return;
    try {
      await navigator.clipboard.writeText(dados.resumo);
      setAviso("Resumo copiado. É só colar no WhatsApp.");
    } catch {
      setAviso("Não consegui copiar. Selecione o texto abaixo.");
    }
  }

  return (
    <section className="painel-catalogo">
      <h1>Alertas de estoque</h1>
      {erro ? <p role="alert">{erro}</p> : null}
      {!dados && !erro ? <p>Carregando…</p> : null}
      {dados ? (
        <>
          {(() => {
            const idade = idadeEnvio;
            const desatualizado = sincronizacaoAtrasada;
            return (
              <section className={`estoque-sync ${desatualizado ? "estoque-sync-atrasado" : "estoque-sync-ok"}`} role={desatualizado ? "alert" : "status"}>
                <strong>{desatualizado ? "Sincronização do estoque atrasada" : "Estoque sincronizado"}</strong>
                <span>{idade === null ? "Não foi possível confirmar o último envio do computador da loja." : `Último envio há ${numero(idade)} h${dados.contatoEm ? ` · ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(dados.contatoEm))}` : ""}.`}</span>
                {desatualizado ? <p>Confira a quantidade no sistema da loja antes de confirmar disponibilidade ao cliente.</p> : null}
              </section>
            );
          })()}
          <p>
            Estoque gerado em {dados.geradoEm ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(dados.geradoEm)) : "—"}. Histórico guardado: {dados.diasRegistrados} {dados.diasRegistrados === 1 ? "dia" : "dias"}.
            {dados.diasRegistrados < 7 ? " A previsão de \"vende X por semana\" aparece depois de uns 7 dias de histórico; até lá valem só os avisos de estoque baixo e de item que acabou." : ""}
            {dados.semBanco ? " O banco de histórico não está ligado neste ambiente." : ""}
          </p>
          <p>
            <button type="button" onClick={() => void carregar()}>Atualizar leitura</button>{" "}
            <button type="button" onClick={registrarHoje}>Registrar o estoque de hoje agora</button>{" "}
            <button type="button" onClick={copiar}>Copiar resumo para o WhatsApp</button>
          </p>
          {aviso ? <p role="status">{aviso}</p> : null}
          <section className="estoque-reposicao" aria-labelledby="estoque-reposicao-titulo">
            <div className="estoque-reposicao-cabeca">
              <div>
                <h2 id="estoque-reposicao-titulo">Sugestão de reposição</h2>
                <p>Compra sugerida para cobrir o prazo do fornecedor mais os dias de segurança.</p>
              </div>
              <label>Dias de segurança
                <select value={diasCobertura} onChange={(event) => { setDiasCobertura(Number(event.target.value) as (typeof DIAS_COBERTURA_OPCOES)[number]); setMostrarReposicao(15); }}>
                  {DIAS_COBERTURA_OPCOES.map((dias) => <option value={dias} key={dias}>{dias} dias</option>)}
                </select>
              </label>
            </div>
            <p className="estoque-nota">A conta desconta o estoque e as unidades em trânsito, soma o prazo de entrega e arredonda ao múltiplo de compra. Produtos sem configuração usam prazo de 7 dias, zero unidades em trânsito e múltiplo 1. A sugestão não envia pedido ao fornecedor; confirme os dados antes da compra.</p>
            {sincronizacaoAtrasada ? <p className="estoque-sync-atrasado">Como a sincronização está atrasada, trate as quantidades sugeridas como preliminares e confirme o saldo físico antes de comprar.</p> : null}
            {erroReposicao ? <p role="status">{erroReposicao}</p> : null}
            {sugestoes.length ? (
              <>
                <p><strong>{sugestoes.length}</strong> itens com consumo estimado e sugestão de reposição.</p>
                <ul className="estoque-reposicao-lista">
                  {sugestoes.slice(0, mostrarReposicao).map(({ alerta }) => <ReposicaoItem key={alerta.chave} alerta={alerta} config={configReposicao[alerta.chave]} diasSeguranca={diasCobertura} onSalvo={(config) => setConfigReposicao((atual) => ({ ...atual, [alerta.chave]: config }))} />)}
                </ul>
                {mostrarReposicao < sugestoes.length ? <button type="button" onClick={() => setMostrarReposicao((n) => n + TAMANHO_PAGINA)}>Mostrar mais {Math.min(TAMANHO_PAGINA, sugestoes.length - mostrarReposicao)}</button> : null}
              </>
            ) : <p>Nenhum item com consumo estimado precisa de reposição para esse alvo.</p>}
          </section>
          <label className="estoque-busca">Buscar alertas por produto ou código
            <input type="search" value={busca} onChange={(event) => { setBusca(event.target.value); setPorGrupo({ esgotado: TAMANHO_PAGINA, acabando: TAMANHO_PAGINA, baixo: TAMANHO_PAGINA, parado: TAMANHO_PAGINA }); }} placeholder="Nome ou código de barras" />
          </label>
          {GRUPOS.map((g) => {
            const lista = listas[g.tipo];
            const visiveis = lista.slice(0, porGrupo[g.tipo]);
            return (
              <section key={g.tipo} className="estoque-grupo" aria-label={g.titulo}>
                <h2>{g.titulo} ({dados.totais[g.tipo]})</h2>
                <p>{g.ajuda}{termo ? ` ${lista.length} encontrados para a busca.` : ""}</p>
                {visiveis.length === 0 ? <p>{termo ? "Nenhum produto corresponde à busca." : "Nada por aqui."}</p> : (
                  <ul>
                    {visiveis.map((a) => (
                      <li key={a.chave}><strong>{a.nome}</strong>: {a.motivo}{a.valorParado ? ` (R$ ${a.valorParado.toFixed(2).replace(".", ",")} parados)` : ""}</li>
                    ))}
                  </ul>
                )}
                {porGrupo[g.tipo] < lista.length ? <button type="button" onClick={() => setPorGrupo((atual) => atualizarContagens(atual, g.tipo, TAMANHO_PAGINA))}>Mostrar mais {Math.min(TAMANHO_PAGINA, lista.length - porGrupo[g.tipo])} ({lista.length - porGrupo[g.tipo]} restantes)</button> : null}
              </section>
            );
          })}
          <h2>Resumo para o WhatsApp</h2>
          <pre style={{ whiteSpace: "pre-wrap" }}>{dados.resumo}</pre>
        </>
      ) : null}
    </section>
  );
}
