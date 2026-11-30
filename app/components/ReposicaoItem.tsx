"use client";

import { useState } from "react";
import type { Alerta } from "../estoque-alertas";
import "./estoque-logistica.css";

export type ConfigReposicao = {
  fornecedor: string;
  prazoDias: number;
  unidadesEmTransito: number;
  multiploCompra: number;
  atualizadoEm: string;
};

export default function ReposicaoItem({ alerta, config, diasSeguranca, onSalvo }: {
  alerta: Alerta;
  config?: ConfigReposicao;
  diasSeguranca: number;
  onSalvo: (config: ConfigReposicao) => void;
}) {
  const [fornecedor, setFornecedor] = useState(config?.fornecedor ?? "");
  const [prazoDias, setPrazoDias] = useState(config?.prazoDias ?? 7);
  const [unidadesEmTransito, setUnidadesEmTransito] = useState(config?.unidadesEmTransito ?? 0);
  const [multiploCompra, setMultiploCompra] = useState(config?.multiploCompra ?? 1);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [salvo, setSalvo] = useState(false);
  const demandaDia = (alerta.vendaPorSemana ?? 0) / 7;
  const alvoUnidades = Math.ceil(demandaDia * (prazoDias + diasSeguranca));
  const falta = Math.max(0, alvoUnidades - alerta.estoque - unidadesEmTransito);
  const quantidade = Math.ceil(falta / multiploCompra) * multiploCompra;

  async function salvar() {
    setSalvando(true);
    setErro("");
    setSalvo(false);
    try {
      const resposta = await fetch("/api/interno/reposicao", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chave: alerta.chave, fornecedor, prazoDias, unidadesEmTransito, multiploCompra }),
      });
      const dados = await resposta.json() as { ok?: boolean; erro?: string; atualizadoEm?: string };
      if (!resposta.ok || !dados.ok) throw new Error("Não foi possível salvar os dados de compra.");
      onSalvo({ fornecedor: fornecedor.trim(), prazoDias, unidadesEmTransito, multiploCompra, atualizadoEm: dados.atualizadoEm ?? new Date().toISOString() });
      setSalvo(true);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível salvar os dados de compra.");
    } finally {
      setSalvando(false);
    }
  }

  return <li className="estoque-reposicao-item">
    <span className="estoque-reposicao-produto"><strong>{alerta.nome}</strong><small>{alerta.estoque} em estoque · {Number(alerta.vendaPorSemana ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}/semana · {prazoDias} d fornecedor + {diasSeguranca} d segurança · {unidadesEmTransito} a caminho</small></span>
    <b>Repor {quantidade}</b>
    <details className="estoque-reposicao-detalhes">
      <summary>{config?.atualizadoEm ? "Editar dados de compra" : "Ajustar fornecedor e prazo"}</summary>
      <div className="estoque-reposicao-campos">
        <label>Fornecedor
          <input maxLength={100} value={fornecedor} disabled={salvando} onChange={(event) => setFornecedor(event.target.value)} placeholder="Nome do fornecedor" />
        </label>
        <label>Prazo (dias)
          <input type="number" min={0} max={120} step={1} value={prazoDias} disabled={salvando} onChange={(event) => setPrazoDias(Math.max(0, Math.min(120, Number(event.target.value) || 0)))} />
        </label>
        <label>Unidades em trânsito
          <input type="number" min={0} max={100000} step={1} value={unidadesEmTransito} disabled={salvando} onChange={(event) => setUnidadesEmTransito(Math.max(0, Math.min(100000, Number(event.target.value) || 0)))} />
        </label>
        <label>Múltiplo da embalagem
          <input type="number" min={1} max={10000} step={1} value={multiploCompra} disabled={salvando} onChange={(event) => setMultiploCompra(Math.max(1, Math.min(10000, Number(event.target.value) || 1)))} />
        </label>
        <button type="button" onClick={() => void salvar()} disabled={salvando}>{salvando ? "Salvando…" : "Salvar dados de compra"}</button>
        {salvo ? <span role="status">Dados salvos.</span> : null}
        {erro ? <span role="alert">{erro}</span> : null}
      </div>
    </details>
  </li>;
}
