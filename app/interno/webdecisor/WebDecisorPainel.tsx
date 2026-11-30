"use client";
import "./webdecisor.css";

import { useEffect, useMemo, useState } from "react";

type Resumo = { clientes: number; vendas: number; valorVendas: number; sngpc: number };
type Cliente = { ClienteID: number; Nome: string | null; CPFMascarado: string | null; Cidade: string | null; Estado: string | null; Telefone: string | null; Email: string | null };
type Venda = { MovimentoID: number; ProdutoId: number; ClienteID: number | null; Data: string; Qtde: number; ValorLiquido: number; VendaOuDevolucao: string | null };
type Dados = { geradoEm: string | null; recebidoEm: string; resumo: Resumo; clientes: Cliente[]; vendas: Venda[]; sngpc: unknown[] };
type Aba = "resumo" | "clientes" | "vendas" | "sngpc";

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const DATA = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");

export default function WebDecisorPainel() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("resumo");
  const [busca, setBusca] = useState("");

  useEffect(() => {
    let ativo = true;
    fetch("/api/interno/webdecisor", { cache: "no-store" })
      .then(async (r) => {
        const corpo = await r.json();
        if (!r.ok) throw new Error(corpo.error || `Erro ${r.status}`);
        return corpo as Dados;
      })
      .then((d) => { if (ativo) setDados(d); })
      .catch((e: Error) => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, []);

  const clientesFiltrados = useMemo(() => {
    if (!dados) return [];
    const termo = busca.trim().toLowerCase();
    if (termo.length < 2) return dados.clientes.slice(0, 100);
    return dados.clientes.filter((c) =>
      [c.Nome, c.Cidade, c.Telefone, c.Email, String(c.ClienteID)].some((v) => v && String(v).toLowerCase().includes(termo))
    ).slice(0, 100);
  }, [dados, busca]);

  if (erro) return <main className="wd-painel"><h1>WebDecisor</h1><p role="alert" className="wd-erro">{erro}</p></main>;
  if (!dados) return <main className="wd-painel"><h1>WebDecisor</h1><p role="status">Carregando…</p></main>;

  return (
    <main className="wd-painel">
      <header className="wd-cabeca">
        <div>
          <p className="wd-kicker">Dados internos</p>
          <h1>WebDecisor</h1>
          <p className="wd-meta">Último envio do PC: {DATA(dados.recebidoEm)}. Vendas: últimos 12 meses.</p>
        </div>
      </header>

      <nav className="wd-abas" aria-label="Seções do WebDecisor">
        {(["resumo", "clientes", "vendas", "sngpc"] as Aba[]).map((a) => (
          <button key={a} type="button" className="wd-aba" aria-pressed={aba === a} onClick={() => setAba(a)}>
            {{ resumo: "Resumo", clientes: "Clientes", vendas: "Vendas", sngpc: "SNGPC" }[a]}
          </button>
        ))}
      </nav>

      {aba === "resumo" && (
        <section className="wd-cards" aria-label="Resumo">
          <div className="wd-card"><span>Clientes ativos</span><strong>{dados.resumo.clientes}</strong></div>
          <div className="wd-card"><span>Vendas (12 meses)</span><strong>{dados.resumo.vendas.toLocaleString("pt-BR")}</strong></div>
          <div className="wd-card"><span>Valor líquido</span><strong>{REAIS.format(dados.resumo.valorVendas)}</strong></div>
          <div className="wd-card"><span>Prescrições SNGPC</span><strong>{dados.resumo.sngpc}</strong></div>
        </section>
      )}

      {aba === "clientes" && (
        <section aria-label="Clientes">
          <label className="wd-busca">
            <span>Buscar cliente (nome, cidade, telefone, e-mail ou número)</span>
            <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite pelo menos 2 letras ou números" />
          </label>
          <div className="wd-tabela-wrap">
            <table className="wd-tabela">
              <thead><tr><th>Nº</th><th>Nome</th><th>CPF</th><th>Cidade</th><th>Telefone</th><th>E-mail</th></tr></thead>
              <tbody>
                {clientesFiltrados.map((c) => (
                  <tr key={c.ClienteID}>
                    <td>{c.ClienteID}</td><td>{c.Nome}</td><td>{c.CPFMascarado}</td><td>{c.Cidade}{c.Estado ? ` / ${c.Estado}` : ""}</td><td>{c.Telefone}</td><td>{c.Email}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="wd-meta">Mostrando até 100 resultados.</p>
        </section>
      )}

      {aba === "vendas" && (
        <section aria-label="Vendas">
          <p className="wd-meta">Últimas 500 vendas dos 12 meses, da mais recente para a mais antiga.</p>
          <div className="wd-tabela-wrap">
            <table className="wd-tabela">
              <thead><tr><th>Data</th><th>Produto</th><th>Cliente</th><th>Qtde</th><th>Valor líquido</th><th>Tipo</th></tr></thead>
              <tbody>
                {dados.vendas.map((v) => (
                  <tr key={v.MovimentoID}>
                    <td>{DATA(v.Data)}</td><td>{v.ProdutoId}</td><td>{v.ClienteID ?? "—"}</td><td>{v.Qtde}</td><td>{REAIS.format(v.ValorLiquido)}</td><td>{v.VendaOuDevolucao}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {aba === "sngpc" && (
        <section aria-label="SNGPC">
          <p className="wd-meta">
            {dados.sngpc.length === 0
              ? "Nenhuma prescrição de controlado registrada nesse envio."
              : `${dados.sngpc.length} prescrições registradas.`}
          </p>
        </section>
      )}
    </main>
  );
}
