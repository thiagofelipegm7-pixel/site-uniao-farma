"use client";
import "./webdecisor.css";

import { useEffect, useMemo, useState } from "react";

type Linha = Record<string, unknown>;
type Dados = {
  geradoEm: string | null;
  recebidoEm: string;
  resumo: { clientes: number; clientesAtivos: number; vendas: number; valorVendas: number; sngpc: number; produtos: number; compras: number; fornecedores: number; vendedores: number };
  clientes: Linha[];
  vendas: Linha[];
  sngpc: Linha[];
  produtos: Linha[];
  compras: Linha[];
  fornecedores: Linha[];
  vendedores: Linha[];
  lojas?: Linha[];
  papel?: "admin" | "gerente" | "atendente";
  permissoes?: Permissoes;
  periodos?: Array<Totais & { id: string; nome: string; inicio: string }>;
  mensal?: Array<Totais & { mes: string; rotulo: string }>;
};
type Permissoes = { custo: boolean; dadosPessoais: boolean; funcionarios: boolean; sngpc: boolean; compras: boolean };
type Totais = { vendas: number; devolucoes: number; valorLiquido: number; cmv: number; margem: number; quantidade: number };
type Aba = "resumo" | "clientes" | "vendas" | "compras" | "produtos" | "fornecedores" | "vendedores" | "lojas" | "sngpc";
type Coluna = { chave: string; nome: string; formata?: (v: unknown) => string; numero?: boolean };
type Situacao = "todos" | "ativos" | "inativos";

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const DATA = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");
const texto = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const moeda = (v: unknown) => (typeof v === "number" ? REAIS.format(v) : "—");
const data = (v: unknown) => (typeof v === "string" && v ? DATA(v) : "—");
const ativo = (v: unknown) => (v === 1 || v === true ? "Ativo" : "Inativo");
const ehAtivo = (l: Linha) => l.Ativo === 1 || l.Ativo === true;
const numero = (v: unknown) => (typeof v === "number" ? v.toLocaleString("pt-BR") : "—");

const ABAS: Array<{ id: Aba; nome: string; temSituacao?: boolean }> = [
  { id: "resumo", nome: "Resumo" },
  { id: "clientes", nome: "Clientes", temSituacao: true },
  { id: "vendas", nome: "Vendas" },
  { id: "compras", nome: "Compras" },
  { id: "produtos", nome: "Produtos e custo", temSituacao: true },
  { id: "fornecedores", nome: "Fornecedores", temSituacao: true },
  { id: "vendedores", nome: "Vendedores", temSituacao: true },
  { id: "lojas", nome: "Lojas" },
  { id: "sngpc", nome: "SNGPC" },
];

const COLUNAS: Partial<Record<Aba, Coluna[]>> = {
  clientes: [
    { chave: "ClienteID", nome: "Nº", numero: true }, { chave: "Nome", nome: "Nome" }, { chave: "Ativo", nome: "Situação", formata: ativo },
    { chave: "CPFMascarado", nome: "CPF" }, { chave: "DataNascimento", nome: "Nascimento", formata: data }, { chave: "Sexo", nome: "Sexo" },
    { chave: "Endereco", nome: "Endereço" }, { chave: "Cidade", nome: "Cidade" }, { chave: "Estado", nome: "UF" },
    { chave: "Telefone", nome: "Telefone" }, { chave: "Email", nome: "E-mail" },
  ],
  vendas: [
    { chave: "Data", nome: "Data", formata: data }, { chave: "ProdutoId", nome: "Produto", numero: true }, { chave: "ClienteID", nome: "Cliente", numero: true },
    { chave: "Qtde", nome: "Qtde", numero: true }, { chave: "ValorLiquido", nome: "Valor líquido", formata: moeda, numero: true },
    { chave: "ValorCusto", nome: "Custo", formata: moeda, numero: true }, { chave: "CMV", nome: "CMV", formata: moeda, numero: true },
    { chave: "FormaPagamento", nome: "Pagamento" }, { chave: "Caixa", nome: "Caixa", numero: true }, { chave: "Entregador", nome: "Entregador" },
    { chave: "Convenio", nome: "Convênio" }, { chave: "VendaOuDevolucao", nome: "Tipo" },
  ],
  compras: [
    { chave: "Data", nome: "Data", formata: data }, { chave: "NotaFiscalId", nome: "Nota", numero: true }, { chave: "ProdutoID", nome: "Produto", numero: true },
    { chave: "FornecedorID", nome: "Fornecedor", numero: true }, { chave: "Qtde", nome: "Qtde", numero: true },
    { chave: "ValorLiquido", nome: "Valor líquido", formata: moeda, numero: true }, { chave: "ValorCusto", nome: "Custo", formata: moeda, numero: true },
    { chave: "CompraOuDevolucao", nome: "Tipo" }, { chave: "Status", nome: "Status" },
  ],
  produtos: [
    { chave: "ProdutoID", nome: "Nº", numero: true }, { chave: "Descricao", nome: "Descrição" }, { chave: "Codigos", nome: "Códigos de barras (todos)" },
    { chave: "Fabricante", nome: "Fabricante" }, { chave: "Grupo", nome: "Grupo" }, { chave: "Categoria", nome: "Categoria" },
    { chave: "Laboratorio", nome: "Laboratório" }, { chave: "PrincipioAtivo", nome: "Princípio ativo" },
    { chave: "EstoqueMinimo", nome: "Estoque mínimo", numero: true }, { chave: "Ativo", nome: "Situação", formata: ativo },
    { chave: "CustoUnitario", nome: "Custo unitário", formata: moeda, numero: true }, { chave: "CustoMedio", nome: "Custo médio", formata: moeda, numero: true },
  ],
  fornecedores: [
    { chave: "FornecedorID", nome: "Nº", numero: true }, { chave: "NomeFantasia", nome: "Nome fantasia" }, { chave: "RazaoSocial", nome: "Razão social" },
    { chave: "CNPJ", nome: "CNPJ" }, { chave: "Cidade", nome: "Cidade" }, { chave: "UF", nome: "UF" }, { chave: "Email", nome: "E-mail" },
    { chave: "Ativo", nome: "Situação", formata: ativo },
  ],
  vendedores: [
    { chave: "VendedorID", nome: "Nº", numero: true }, { chave: "Nome", nome: "Nome" }, { chave: "CPFMascarado", nome: "CPF" },
    { chave: "Email", nome: "E-mail" }, { chave: "Ativo", nome: "Situação", formata: ativo },
  ],
  lojas: [
    { chave: "CodigoLoja", nome: "Nº", numero: true }, { chave: "NomeLoja", nome: "Loja" }, { chave: "RazaoSocial", nome: "Razão social" },
    { chave: "CNPJ", nome: "CNPJ" }, { chave: "Endereco", nome: "Endereço" }, { chave: "Numero", nome: "Nº" }, { chave: "Bairro", nome: "Bairro" },
    { chave: "Cidade", nome: "Cidade" }, { chave: "Estado", nome: "UF" }, { chave: "Cep", nome: "CEP" },
  ],
};

const CHAVES_DAS_ABAS: Array<Exclude<Aba, "resumo" | "sngpc">> = ["clientes", "vendas", "compras", "produtos", "fornecedores", "vendedores", "lojas"];

/** Tabela com busca, filtro de situação, ordenação por coluna e cabeçalho fixo. */
function Tabela({ aba, linhas, busca, situacao, rotulo }: { aba: Aba; linhas: Linha[]; busca: string; situacao: Situacao; rotulo: string }) {
  const colunas = COLUNAS[aba] ?? [];
  const [ordem, setOrdem] = useState<{ chave: string; sentido: 1 | -1 } | null>(null);

  const temData = colunas.some((c) => c.chave === "Data");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    let lista = linhas;
    if (situacao !== "todos") lista = lista.filter((l) => (situacao === "ativos" ? ehAtivo(l) : !ehAtivo(l)));
    if (temData && (de || ate)) {
      lista = lista.filter((l) => {
        const dia = typeof l.Data === "string" ? l.Data.slice(0, 10) : "";
        return (!de || dia >= de) && (!ate || dia <= ate);
      });
    }
    if (termo.length >= 2) {
      lista = lista.filter((l) => Object.values(l).some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(termo)));
    }
    if (ordem) {
      lista = [...lista].sort((a, b) => {
        const va = a[ordem.chave]; const vb = b[ordem.chave];
        if (va === vb) return 0;
        if (va === null || va === undefined) return 1;
        if (vb === null || vb === undefined) return -1;
        if (typeof va === "number" && typeof vb === "number") return (va - vb) * ordem.sentido;
        return String(va).localeCompare(String(vb), "pt-BR", { numeric: true }) * ordem.sentido;
      });
    }
    return lista;
  }, [linhas, busca, situacao, ordem, de, ate, temData]);

  const exportarCsv = () => {
    const cabecalho = colunas.map((c) => c.nome);
    const linhasCsv = filtradas.map((l) => colunas.map((c) => {
      const valor = c.formata ? c.formata(l[c.chave]) : texto(l[c.chave]);
      return `"${String(valor).replace(/"/g, '""')}"`;
    }).join(";"));
    // Separador ";" e BOM para o Excel abrir com acentos certos no Brasil.
    const conteudo = "﻿" + [cabecalho.join(";"), ...linhasCsv].join("\r\n");
    const url = URL.createObjectURL(new Blob([conteudo], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `webdecisor-${aba}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const mostradas = filtradas.slice(0, 200);
  const alternarOrdem = (chave: string) => {
    setOrdem((atual) => (atual?.chave === chave ? (atual.sentido === 1 ? { chave, sentido: -1 } : null) : { chave, sentido: 1 }));
  };

  return (
    <section aria-label={rotulo} className="wd-secao">
      <div className="wd-resumo-linha">
        <p className="wd-meta">
          <strong>{filtradas.length.toLocaleString("pt-BR")}</strong> de {linhas.length.toLocaleString("pt-BR")} registros
          {filtradas.length > 200 ? " · mostrando os 200 primeiros" : ""}
        </p>
        <button type="button" className="wd-chip" onClick={exportarCsv} disabled={filtradas.length === 0}>Exportar para planilha (CSV)</button>
      </div>
      {temData && (
        <div className="wd-periodo-botoes" role="group" aria-label="Filtrar por data">
          <label className="wd-data">De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label className="wd-data">Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
          {(de || ate) && <button type="button" className="wd-limpar" onClick={() => { setDe(""); setAte(""); }}>Limpar datas</button>}
        </div>
      )}
      {filtradas.length === 0 ? (
        <p className="wd-vazio" role="status">Nenhum registro encontrado com esses filtros.</p>
      ) : (
        <div className="wd-tabela-wrap">
          <table className="wd-tabela">
            <thead>
              <tr>
                {colunas.map((c) => {
                  const ativa = ordem?.chave === c.chave;
                  return (
                    <th key={c.chave} scope="col" className={c.numero ? "wd-num" : undefined} aria-sort={ativa ? (ordem!.sentido === 1 ? "ascending" : "descending") : "none"}>
                      <button type="button" className="wd-ordenar" onClick={() => alternarOrdem(c.chave)}>
                        {c.nome}<span aria-hidden="true">{ativa ? (ordem!.sentido === 1 ? " ▲" : " ▼") : ""}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {mostradas.map((l, i) => (
                <tr key={`${String(l[colunas[0].chave])}-${i}`}>
                  {colunas.map((c) => (
                    <td key={c.chave} className={c.numero ? "wd-num" : undefined}>{c.formata ? c.formata(l[c.chave]) : texto(l[c.chave])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function WebDecisorPainel() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("resumo");
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<Situacao>("todos");
  const [periodo, setPeriodo] = useState<string>("12m");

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

  // Contagem de resultados da busca em cada seção, para mostrar onde a palavra aparece.
  const porSecao = useMemo(() => {
    if (!dados) return {} as Record<string, number>;
    const termo = busca.trim().toLowerCase();
    if (termo.length < 2) return {} as Record<string, number>;
    const contar = (lista: Linha[] = []) => lista.filter((l) => Object.values(l).some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(termo))).length;
    return {
      clientes: contar(dados.clientes), vendas: contar(dados.vendas), compras: contar(dados.compras),
      produtos: contar(dados.produtos), fornecedores: contar(dados.fornecedores), vendedores: contar(dados.vendedores), lojas: contar(dados.lojas),
    } as Record<string, number>;
  }, [dados, busca]);

  if (erro) return <main className="wd-painel"><h1>WebDecisor</h1><p role="alert" className="wd-erro">{erro}</p></main>;
  if (!dados) return <main className="wd-painel"><h1>WebDecisor</h1><p role="status">Carregando…</p></main>;

  const r = dados.resumo;
  const linhasDaAba = (id: Exclude<Aba, "resumo" | "sngpc">): Linha[] => {
    if (id === "lojas") return dados.lojas ?? [];
    return dados[id] ?? [];
  };
  const temBusca = busca.trim().length >= 2;

  return (
    <main className="wd-painel">
      <header className="wd-cabeca">
        <div>
          <p className="wd-kicker">Dados internos · acesso restrito</p>
          <h1>WebDecisor</h1>
          <p className="wd-meta">Último envio do PC: {DATA(dados.recebidoEm)}. Vendas e compras: últimos 12 meses.</p>
          {dados.papel && (
            <p className="wd-meta" role="note">
              Seu acesso: <strong>{dados.papel}</strong>.
              {dados.papel !== "admin" && " Algumas informações ficam restritas a outros perfis (custo, dados pessoais, funcionários e SNGPC)."}
            </p>
          )}
        </div>
      </header>

      <div className="wd-busca-global" role="search">
        <label htmlFor="wd-busca-geral">Buscar em tudo</label>
        <div className="wd-busca-campo">
          <input id="wd-busca-geral" type="search" value={busca} onChange={(e) => setBusca(e.target.value)}
            placeholder="Nome, código, cidade, telefone, CNPJ, código de barras…" autoComplete="off" />
          {busca && <button type="button" className="wd-limpar" onClick={() => setBusca("")} aria-label="Limpar busca">Limpar</button>}
        </div>
        {temBusca && (
          <ul className="wd-resultados-chips" aria-label="Onde a busca aparece">
            {CHAVES_DAS_ABAS.map((id) => (
              <li key={id}>
                <button type="button" className="wd-chip" onClick={() => setAba(id)} aria-pressed={aba === id}>
                  {ABAS.find((a) => a.id === id)?.nome}: <strong>{porSecao[id] ?? 0}</strong>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <nav className="wd-abas" aria-label="Seções do WebDecisor">
        {ABAS.map((a) => (
          <button key={a.id} type="button" className="wd-aba" aria-pressed={aba === a.id} onClick={() => setAba(a.id)}>{a.nome}</button>
        ))}
      </nav>

      {ABAS.find((a) => a.id === aba)?.temSituacao && (
        <div className="wd-situacao" role="group" aria-label="Filtrar por situação">
          {(["todos", "ativos", "inativos"] as Situacao[]).map((s) => (
            <button key={s} type="button" className="wd-chip" aria-pressed={situacao === s} onClick={() => setSituacao(s)}>
              {s === "todos" ? "Todos" : s === "ativos" ? "Só ativos" : "Só inativos"}
            </button>
          ))}
        </div>
      )}

      {aba === "resumo" && (
        <section className="wd-cards" aria-label="Resumo">
          <div className="wd-card"><span>Clientes (ativos / total)</span><strong>{r.clientesAtivos} / {r.clientes}</strong></div>
          <div className="wd-card"><span>Vendas (12 meses)</span><strong>{numero(r.vendas)}</strong></div>
          <div className="wd-card"><span>Valor líquido vendido</span><strong>{REAIS.format(r.valorVendas)}</strong></div>
          <div className="wd-card"><span>Compras (12 meses)</span><strong>{numero(r.compras)}</strong></div>
          <div className="wd-card"><span>Produtos</span><strong>{numero(r.produtos)}</strong></div>
          <div className="wd-card"><span>Fornecedores</span><strong>{r.fornecedores}</strong></div>
          <div className="wd-card"><span>Vendedores</span><strong>{r.vendedores}</strong></div>
          <div className="wd-card"><span>Prescrições SNGPC</span><strong>{r.sngpc}</strong></div>
        </section>
      )}

      {aba === "vendas" && (dados.periodos?.length ?? 0) > 0 && (
        <section aria-label="Vendas por período" className="wd-secao wd-periodos">
          <div className="wd-periodo-botoes" role="group" aria-label="Escolher período">
            {(dados.periodos ?? []).map((p) => (
              <button key={p.id} type="button" className="wd-chip" aria-pressed={periodo === p.id} onClick={() => setPeriodo(p.id)}>{p.nome}</button>
            ))}
          </div>
          {(() => {
            const p = (dados.periodos ?? []).find((x) => x.id === periodo) ?? dados.periodos![0];
            return (
              <>
                <p className="wd-meta">Desde {DATA(p.inicio)} até hoje.</p>
                <div className="wd-cards">
                  <div className="wd-card"><span>Vendas</span><strong>{numero(p.vendas)}</strong></div>
                  <div className="wd-card"><span>Devoluções</span><strong>{numero(p.devolucoes)}</strong></div>
                  <div className="wd-card"><span>Valor líquido</span><strong>{REAIS.format(p.valorLiquido)}</strong></div>
                  <div className="wd-card"><span>CMV (custo)</span><strong>{REAIS.format(p.cmv)}</strong></div>
                  <div className="wd-card"><span>Margem bruta</span><strong>{REAIS.format(p.margem)}</strong></div>
                  <div className="wd-card"><span>Margem %</span><strong>{p.valorLiquido ? `${((p.margem / p.valorLiquido) * 100).toFixed(1).replace(".", ",")}%` : "—"}</strong></div>
                </div>
              </>
            );
          })()}
          {(dados.mensal?.length ?? 0) > 0 && (() => {
            const maximo = Math.max(...(dados.mensal ?? []).map((m) => Math.abs(m.valorLiquido)), 1);
            return (
              <div className="wd-tabela-wrap">
                <table className="wd-tabela">
                  <thead><tr>
                    <th scope="col">Mês</th><th scope="col" className="wd-num">Vendas</th><th scope="col" className="wd-num">Devoluções</th>
                    <th scope="col" className="wd-num">Valor líquido</th><th scope="col" className="wd-num">Margem</th><th scope="col">Evolução</th>
                  </tr></thead>
                  <tbody>
                    {(dados.mensal ?? []).map((m) => (
                      <tr key={m.mes}>
                        <td>{m.rotulo}</td><td className="wd-num">{numero(m.vendas)}</td><td className="wd-num">{numero(m.devolucoes)}</td>
                        <td className="wd-num">{REAIS.format(m.valorLiquido)}</td><td className="wd-num">{REAIS.format(m.margem)}</td>
                        <td><span className="wd-barra" aria-hidden="true"><i style={{ width: `${Math.round((Math.abs(m.valorLiquido) / maximo) * 100)}%` }} /></span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </section>
      )}

      {CHAVES_DAS_ABAS.includes(aba as Exclude<Aba, "resumo" | "sngpc">) && (
        <Tabela aba={aba} linhas={linhasDaAba(aba as Exclude<Aba, "resumo" | "sngpc">)} busca={busca} situacao={situacao}
          rotulo={ABAS.find((a) => a.id === aba)?.nome ?? ""} />
      )}

      {aba === "sngpc" && (
        <section aria-label="SNGPC" className="wd-secao">
          <p className="wd-vazio">
            {dados.sngpc.length === 0 ? "Nenhuma prescrição de controlado registrada nesse envio." : `${dados.sngpc.length} prescrições registradas.`}
          </p>
        </section>
      )}
    </main>
  );
}
