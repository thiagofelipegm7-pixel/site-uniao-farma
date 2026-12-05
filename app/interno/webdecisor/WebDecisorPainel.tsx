"use client";
import "./webdecisor.css";

import { useEffect, useState } from "react";
import WebDecisorDashboard from "./WebDecisorDashboard";
import { dataBR, dataHoraBR, lerJson } from "./formatos";

type Linha = Record<string, unknown>;
type Permissoes = { custo: boolean; dadosPessoais: boolean; funcionarios: boolean; sngpc: boolean; compras: boolean };
type Totais = { vendas: number; devolucoes: number; valorLiquido: number; cmv?: number; margem?: number; quantidade?: number };
type Resumo = { clientes: number; clientesAtivos: number; vendas: number; valorVendas: number; sngpc: number; produtos: number; compras: number; fornecedores: number; vendedores: number };
type Resposta = {
  papel?: "admin" | "gerente" | "atendente";
  permissoes?: Permissoes;
  recebidoEm: string;
  resumo: Resumo;
  periodos?: Array<Totais & { id: string; nome: string; inicio: string }>;
  // Série mensal do Worker: valor líquido vem em "valor" (não existe devoluções por mês).
  mensal?: Array<{ mes: string; rotulo: string; valor: number; vendas: number; cmv?: number; margem?: number }>;
};
type Lista = { total: number; filtrado: number; pagina: number; paginas: number; tamanho: number; linhas: Linha[] };
type Aba = "resumo" | "dashboard" | "clientes" | "vendas" | "compras" | "produtos" | "fornecedores" | "vendedores" | "lojas" | "sngpc";
type Coluna = { chave: string; nome: string; formata?: (v: unknown) => string; numero?: boolean };
type Situacao = "todos" | "ativos" | "inativos";

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const texto = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const moeda = (v: unknown) => (typeof v === "number" ? REAIS.format(v) : "—");
const data = (v: unknown) => dataBR(v);
const restrito = "Restrito ao seu perfil";
const ativo = (v: unknown) => (v === 1 || v === true ? "Ativo" : "Inativo");
const numero = (v: unknown) => (typeof v === "number" ? v.toLocaleString("pt-BR") : "—");

const ABAS: Array<{ id: Aba; nome: string; temSituacao?: boolean }> = [
  { id: "resumo", nome: "Resumo" },
  { id: "dashboard", nome: "Dashboard" },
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

const SEM_LISTA: Aba[] = ["resumo", "dashboard", "sngpc"];

/** Busca a lista da seção no servidor (busca, filtro, ordenação e página). */
function montarQuery(aba: Aba, opcoes: { q: string; situacao: Situacao; de: string; ate: string; ordem: string | null; sentido: "asc" | "desc"; pagina: number; tamanho: number }) {
  const p = new URLSearchParams({ aba, pagina: String(opcoes.pagina), tamanho: String(opcoes.tamanho) });
  if (opcoes.q.trim().length >= 2) p.set("q", opcoes.q.trim());
  if (opcoes.situacao !== "todos") p.set("situacao", opcoes.situacao);
  if (opcoes.de) p.set("de", opcoes.de);
  if (opcoes.ate) p.set("ate", opcoes.ate);
  if (opcoes.ordem) { p.set("ordem", opcoes.ordem); p.set("sentido", opcoes.sentido); }
  return `/api/interno/webdecisor/lista?${p.toString()}`;
}

/** Tabela paginada, com busca, situação, datas, ordenação por coluna e exportação. Tudo acontece no servidor. */
function Tabela({ aba, busca, situacao, rotulo, temSituacao }: { aba: Aba; busca: string; situacao: Situacao; rotulo: string; temSituacao: boolean }) {
  const colunas = COLUNAS[aba] ?? [];
  const temData = colunas.some((c) => c.chave === "Data");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [ordem, setOrdem] = useState<{ chave: string; sentido: "asc" | "desc" } | null>(null);
  const [pagina, setPagina] = useState(1);
  const [lista, setLista] = useState<Lista | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(false);

  // Volta para a página 1 quando a busca ou o filtro mudam.
  useEffect(() => { setPagina(1); }, [busca, situacao, de, ate, ordem, aba]);

  useEffect(() => {
    const controle = new AbortController();
    setCarregando(true);
    setErro(null);
    fetch(montarQuery(aba, { q: busca, situacao: temSituacao ? situacao : "todos", de, ate, ordem: ordem?.chave ?? null, sentido: ordem?.sentido ?? "asc", pagina, tamanho: 50 }), { cache: "no-store", signal: controle.signal })
      .then((r) => lerJson<Lista>(r))
      .then((l) => { setLista(l); setCarregando(false); })
      .catch((e: Error) => { if (e.name !== "AbortError") { setErro(e.message); setCarregando(false); } });
    return () => controle.abort();
  }, [aba, busca, situacao, temSituacao, de, ate, ordem, pagina]);

  const alternarOrdem = (chave: string) => {
    setOrdem((atual) => (atual?.chave === chave ? (atual.sentido === "asc" ? { chave, sentido: "desc" } : null) : { chave, sentido: "asc" }));
  };

  const exportarCsv = async () => {
    const p = new URLSearchParams(montarQuery(aba, { q: busca, situacao: temSituacao ? situacao : "todos", de, ate, ordem: ordem?.chave ?? null, sentido: ordem?.sentido ?? "asc", pagina: 1, tamanho: 5000 }).split("?")[1]);
    setErro(null);
    let corpo: Lista;
    try {
      corpo = await lerJson<Lista>(await fetch(`/api/interno/webdecisor/lista?${p.toString()}`, { cache: "no-store" }));
    } catch (e) {
      // Falha na exportação não derruba a tabela: mostra o motivo acima da lista.
      setErro(`Não foi possível exportar: ${(e as Error).message}`);
      return;
    }
    const cabecalho = colunas.map((c) => c.nome).join(";");
    const linhasCsv = corpo.linhas.map((l) => colunas.map((c) => {
      const valor = c.formata ? c.formata(l[c.chave]) : texto(l[c.chave]);
      return `"${String(valor).replace(/"/g, '""')}"`;
    }).join(";"));
    // Separador ";" e BOM para o Excel abrir com acentos certos no Brasil.
    const conteudo = "﻿" + [cabecalho, ...linhasCsv].join("\r\n");
    const url = URL.createObjectURL(new Blob([conteudo], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `webdecisor-${aba}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section aria-label={rotulo} className="wd-secao">
      <div className="wd-resumo-linha">
        <p className="wd-meta" aria-live="polite">
          {erro ? null : lista ? (
            <>
              <strong>{lista.filtrado.toLocaleString("pt-BR")}</strong> de {lista.total.toLocaleString("pt-BR")} registros
              {lista.paginas > 1 ? ` · página ${lista.pagina} de ${lista.paginas}` : ""}
            </>
          ) : "Carregando…"}
        </p>
        <button type="button" className="wd-chip" onClick={exportarCsv} disabled={!lista || lista.filtrado === 0}>Exportar para planilha (CSV)</button>
      </div>
      {temData && (
        <div className="wd-periodo-botoes" role="group" aria-label="Filtrar por data">
          <label className="wd-data">De <input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label className="wd-data">Até <input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
          {(de || ate) && <button type="button" className="wd-limpar" onClick={() => { setDe(""); setAte(""); }}>Limpar datas</button>}
        </div>
      )}
      {erro && <p className="wd-erro" role="alert">{erro}</p>}
      {!erro && lista && lista.filtrado === 0 && (
        <p className="wd-vazio" role="status">Nenhum registro encontrado com esses filtros.</p>
      )}
      {lista && lista.filtrado > 0 && (
        <div className="wd-tabela-wrap" aria-busy={carregando}>
          <table className="wd-tabela">
            <thead>
              <tr>
                {colunas.map((c) => {
                  const ativa = ordem?.chave === c.chave;
                  return (
                    <th key={c.chave} scope="col" className={c.numero ? "wd-num" : undefined} aria-sort={ativa ? (ordem!.sentido === "asc" ? "ascending" : "descending") : "none"}>
                      <button type="button" className="wd-ordenar" onClick={() => alternarOrdem(c.chave)}>
                        {c.nome}<span aria-hidden="true">{ativa ? (ordem!.sentido === "asc" ? " ▲" : " ▼") : ""}</span>
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {lista.linhas.map((l, i) => (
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
      {lista && lista.paginas > 1 && (
        <nav className="wd-paginacao" aria-label="Páginas">
          <button type="button" className="wd-chip" onClick={() => setPagina((p) => Math.max(1, p - 1))} disabled={pagina <= 1}>← Anterior</button>
          <span className="wd-meta">Página {pagina} de {lista.paginas}</span>
          <button type="button" className="wd-chip" onClick={() => setPagina((p) => Math.min(lista.paginas, p + 1))} disabled={pagina >= lista.paginas}>Próxima →</button>
        </nav>
      )}
    </section>
  );
}

export default function WebDecisorPainel() {
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("resumo");
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<Situacao>("todos");
  const [periodo, setPeriodo] = useState<string>("12m");

  useEffect(() => {
    let ativo = true;
    fetch("/api/interno/webdecisor", { cache: "no-store" })
      .then((r) => lerJson<Resposta>(r))
      .then((d) => { if (ativo) setDados(d); })
      .catch((e: Error) => { if (ativo) setErro(e.message); });
    return () => { ativo = false; };
  }, []);

  if (erro) return <main className="wd-painel"><h1>WebDecisor</h1><p role="alert" className="wd-erro">{erro}</p></main>;
  if (!dados) return <main className="wd-painel"><h1>WebDecisor</h1><p role="status">Carregando…</p></main>;

  const r = dados.resumo;
  const abaAtual = ABAS.find((a) => a.id === aba);
  // Sem permissão para a seção, o servidor já manda lista vazia: mostramos o motivo em vez de "nenhum registro".
  const pode = dados.permissoes ?? { custo: false, dadosPessoais: false, funcionarios: false, sngpc: false, compras: false };
  const secaoBloqueada = (aba === "compras" || aba === "fornecedores") ? !pode.compras : aba === "vendedores" ? !pode.funcionarios : false;
  const valorRestrito = (permitido: boolean, valor: number) => (permitido ? numero(valor) : restrito);

  return (
    <main className="wd-painel">
      <header className="wd-cabeca">
        <div>
          <p className="wd-kicker">Dados internos · acesso restrito</p>
          <h1>WebDecisor</h1>
          <p className="wd-meta">Último envio do PC: {dataHoraBR(dados.recebidoEm)}. Vendas e compras: últimos 12 meses.</p>
          {dados.papel && (
            <p className="wd-meta" role="note">
              Seu acesso: <strong>{dados.papel}</strong>.
              {dados.papel !== "admin" && " Algumas informações ficam restritas a outros perfis (custo, dados pessoais, funcionários e SNGPC)."}
            </p>
          )}
        </div>
      </header>

      <div className="wd-busca-global" role="search">
        <label htmlFor="wd-busca-geral">Buscar nesta seção</label>
        <div className="wd-busca-campo">
          <input id="wd-busca-geral" type="search" value={busca} onChange={(e) => setBusca(e.target.value)}
            placeholder="Nome, código, cidade, telefone, CNPJ, código de barras…" autoComplete="off" />
          {busca && <button type="button" className="wd-limpar" onClick={() => setBusca("")} aria-label="Limpar busca">Limpar</button>}
        </div>
        <p className="wd-meta">Acentos e maiúsculas não importam. Digite pelo menos 2 caracteres.</p>
      </div>

      <nav className="wd-abas" aria-label="Seções do WebDecisor">
        {ABAS.map((a) => (
          <button key={a.id} type="button" className="wd-aba" aria-pressed={aba === a.id} onClick={() => setAba(a.id)}>{a.nome}</button>
        ))}
      </nav>

      {abaAtual?.temSituacao && (
        <div className="wd-situacao" role="group" aria-label="Filtrar por situação">
          {(["todos", "ativos", "inativos"] as Situacao[]).map((s) => (
            <button key={s} type="button" className="wd-chip" aria-pressed={situacao === s} onClick={() => setSituacao(s)}>
              {s === "todos" ? "Todos" : s === "ativos" ? "Só ativos" : "Só inativos"}
            </button>
          ))}
        </div>
      )}

      {aba === "dashboard" && <WebDecisorDashboard />}

      {aba === "resumo" && (
        <>
          <section className="wd-cards" aria-label="Resumo">
            <div className="wd-card"><span>Clientes (ativos / total)</span><strong>{r.clientesAtivos} / {r.clientes}</strong></div>
            <div className="wd-card"><span>Vendas (12 meses)</span><strong>{numero(r.vendas)}</strong></div>
            <div className="wd-card"><span>Valor líquido vendido</span><strong>{REAIS.format(r.valorVendas)}</strong></div>
            <div className="wd-card"><span>Compras (12 meses)</span><strong>{valorRestrito(pode.compras, r.compras)}</strong></div>
            <div className="wd-card"><span>Produtos</span><strong>{numero(r.produtos)}</strong></div>
            <div className="wd-card"><span>Fornecedores</span><strong>{valorRestrito(pode.compras, r.fornecedores)}</strong></div>
            <div className="wd-card"><span>Vendedores</span><strong>{valorRestrito(pode.funcionarios, r.vendedores)}</strong></div>
            <div className="wd-card"><span>Prescrições SNGPC</span><strong>{valorRestrito(pode.sngpc, r.sngpc)}</strong></div>
          </section>
        </>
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
                <p className="wd-meta">Desde {dataBR(p.inicio)} até hoje.</p>
                <div className="wd-cards">
                  <div className="wd-card"><span>Vendas</span><strong>{numero(p.vendas)}</strong></div>
                  <div className="wd-card"><span>Devoluções</span><strong>{numero(p.devolucoes)}</strong></div>
                  <div className="wd-card"><span>Valor líquido</span><strong>{REAIS.format(p.valorLiquido)}</strong></div>
                  {dados.permissoes?.custo && <div className="wd-card"><span>CMV (custo)</span><strong>{REAIS.format(p.cmv ?? 0)}</strong></div>}
                  {dados.permissoes?.custo && <div className="wd-card"><span>Margem bruta</span><strong>{REAIS.format(p.margem ?? 0)}</strong></div>}
                  {dados.permissoes?.custo && <div className="wd-card"><span>Margem %</span><strong>{p.valorLiquido ? `${(((p.margem ?? 0) / p.valorLiquido) * 100).toFixed(1).replace(".", ",")}%` : "—"}</strong></div>}
                </div>
              </>
            );
          })()}
          {(dados.mensal?.length ?? 0) > 0 && (() => {
            const maximo = Math.max(...(dados.mensal ?? []).map((m) => Math.abs(m.valor)), 1);
            return (
              <div className="wd-tabela-wrap">
                <table className="wd-tabela">
                  <thead><tr>
                    <th scope="col">Mês</th><th scope="col" className="wd-num">Vendas</th><th scope="col" className="wd-num">Devoluções</th>
                    <th scope="col" className="wd-num">Valor líquido</th>{dados.permissoes?.custo && <th scope="col" className="wd-num">Margem</th>}<th scope="col">Evolução</th>
                  </tr></thead>
                  <tbody>
                    {(dados.mensal ?? []).map((m) => (
                      <tr key={m.mes}>
                        <td>{m.rotulo}</td><td className="wd-num">{numero(m.vendas)}</td>
                        <td className="wd-num">{REAIS.format(m.valor)}</td>{dados.permissoes?.custo && <td className="wd-num">{REAIS.format(m.margem ?? 0)}</td>}
                        <td><span className="wd-barra" aria-hidden="true"><i style={{ width: `${Math.round((Math.abs(m.valor) / maximo) * 100)}%` }} /></span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </section>
      )}

      {!SEM_LISTA.includes(aba) && !secaoBloqueada && (
        // key por seção: a página, a ordenação e as datas voltam ao início ao trocar de aba, sem pedido extra.
        <Tabela key={aba} aba={aba} busca={busca} situacao={situacao} temSituacao={!!abaAtual?.temSituacao} rotulo={abaAtual?.nome ?? ""} />
      )}

      {secaoBloqueada && (
        <p className="wd-vazio" role="status">Esta seção não está disponível para o seu perfil ({dados.papel}).</p>
      )}

      {aba === "sngpc" && (
        <section aria-label="SNGPC" className="wd-secao">
          {!pode.sngpc ? (
            <p className="wd-vazio" role="status">A SNGPC é restrita ao perfil administrador.</p>
          ) : (
            <p className="wd-vazio">
              {r.sngpc === 0 ? "Nenhuma prescrição de controlado registrada nesse envio." : `${r.sngpc} prescrições registradas.`}
            </p>
          )}
        </section>
      )}
    </main>
  );
}
