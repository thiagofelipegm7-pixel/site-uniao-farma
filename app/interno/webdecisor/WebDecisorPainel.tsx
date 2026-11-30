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
};
type Aba = "resumo" | "clientes" | "vendas" | "compras" | "produtos" | "fornecedores" | "vendedores" | "lojas" | "sngpc";

const ABAS: Array<[Aba, string]> = [
  ["resumo", "Resumo"], ["clientes", "Clientes"], ["vendas", "Vendas"], ["compras", "Compras"],
  ["produtos", "Produtos e custo"], ["fornecedores", "Fornecedores"], ["vendedores", "Vendedores"], ["lojas", "Lojas"], ["sngpc", "SNGPC"],
];

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const DATA = (iso: string) => new Date(iso).toLocaleDateString("pt-BR");
const texto = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : String(v));
const moeda = (v: unknown) => (typeof v === "number" ? REAIS.format(v) : "—");

/** Tabela com busca em todas as colunas de texto. Mostra até 200 linhas por vez. */
function Tabela({ linhas, colunas, rotulo }: { linhas: Linha[]; colunas: Array<[string, string, ((v: unknown) => string)?]>; rotulo: string }) {
  const [busca, setBusca] = useState("");
  const filtradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (termo.length < 2) return linhas.slice(0, 200);
    return linhas.filter((l) => Object.values(l).some((v) => v !== null && v !== undefined && String(v).toLowerCase().includes(termo))).slice(0, 200);
  }, [linhas, busca]);
  return (
    <section aria-label={rotulo}>
      <label className="wd-busca">
        <span>Buscar em {rotulo.toLowerCase()} (digite pelo menos 2 caracteres)</span>
        <input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      <p className="wd-meta">{linhas.length.toLocaleString("pt-BR")} no envio. Mostrando até 200.</p>
      <div className="wd-tabela-wrap">
        <table className="wd-tabela">
          <thead><tr>{colunas.map(([chave, nome]) => <th key={chave}>{nome}</th>)}</tr></thead>
          <tbody>
            {filtradas.map((l, i) => (
              <tr key={String(l[colunas[0][0]] ?? i) + i}>
                {colunas.map(([chave, , formata]) => <td key={chave}>{formata ? formata(l[chave]) : texto(l[chave])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function WebDecisorPainel() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("resumo");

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

  if (erro) return <main className="wd-painel"><h1>WebDecisor</h1><p role="alert" className="wd-erro">{erro}</p></main>;
  if (!dados) return <main className="wd-painel"><h1>WebDecisor</h1><p role="status">Carregando…</p></main>;

  const r = dados.resumo;
  return (
    <main className="wd-painel">
      <header className="wd-cabeca">
        <div>
          <p className="wd-kicker">Dados internos</p>
          <h1>WebDecisor</h1>
          <p className="wd-meta">Último envio do PC: {DATA(dados.recebidoEm)}. Vendas e compras: últimos 12 meses.</p>
        </div>
      </header>

      <nav className="wd-abas" aria-label="Seções do WebDecisor">
        {ABAS.map(([valor, nome]) => (
          <button key={valor} type="button" className="wd-aba" aria-pressed={aba === valor} onClick={() => setAba(valor)}>{nome}</button>
        ))}
      </nav>

      {aba === "resumo" && (
        <section className="wd-cards" aria-label="Resumo">
          <div className="wd-card"><span>Clientes (ativos / total)</span><strong>{r.clientesAtivos} / {r.clientes}</strong></div>
          <div className="wd-card"><span>Vendas (12 meses)</span><strong>{r.vendas.toLocaleString("pt-BR")}</strong></div>
          <div className="wd-card"><span>Valor líquido vendido</span><strong>{REAIS.format(r.valorVendas)}</strong></div>
          <div className="wd-card"><span>Compras (12 meses)</span><strong>{r.compras.toLocaleString("pt-BR")}</strong></div>
          <div className="wd-card"><span>Produtos</span><strong>{r.produtos.toLocaleString("pt-BR")}</strong></div>
          <div className="wd-card"><span>Fornecedores</span><strong>{r.fornecedores}</strong></div>
          <div className="wd-card"><span>Vendedores</span><strong>{r.vendedores}</strong></div>
          <div className="wd-card"><span>Prescrições SNGPC</span><strong>{r.sngpc}</strong></div>
        </section>
      )}

      {aba === "clientes" && (
        <Tabela rotulo="Clientes" linhas={dados.clientes} colunas={[
          ["ClienteID", "Nº"], ["Nome", "Nome"], ["Ativo", "Situação", (v) => (v === 1 || v === true ? "Ativo" : "Inativo")],
          ["CPFMascarado", "CPF"], ["DataNascimento", "Nascimento", (v) => (typeof v === "string" ? DATA(v) : "—")], ["Sexo", "Sexo"],
          ["Endereco", "Endereço"], ["Cidade", "Cidade"], ["Estado", "UF"], ["Telefone", "Telefone"], ["Email", "E-mail"],
        ]} />
      )}
      {aba === "vendas" && (
        <Tabela rotulo="Vendas" linhas={dados.vendas} colunas={[
          ["Data", "Data", (v) => (typeof v === "string" ? DATA(v) : "—")], ["ProdutoId", "Produto"], ["ClienteID", "Cliente"],
          ["Qtde", "Qtde"], ["ValorLiquido", "Valor líquido", moeda], ["ValorCusto", "Custo", moeda], ["CMV", "CMV", moeda],
          ["FormaPagamento", "Pagamento"], ["Caixa", "Caixa"], ["Entregador", "Entregador"], ["Convenio", "Convênio"], ["VendaOuDevolucao", "Tipo"],
        ]} />
      )}
      {aba === "compras" && (
        <Tabela rotulo="Compras" linhas={dados.compras} colunas={[
          ["Data", "Data", (v) => (typeof v === "string" ? DATA(v) : "—")], ["NotaFiscalId", "Nota"], ["ProdutoID", "Produto"],
          ["FornecedorID", "Fornecedor"], ["Qtde", "Qtde"], ["ValorLiquido", "Valor líquido", moeda], ["ValorCusto", "Custo", moeda],
          ["CompraOuDevolucao", "Tipo"], ["Status", "Status"],
        ]} />
      )}
      {aba === "produtos" && (
        <Tabela rotulo="Produtos" linhas={dados.produtos} colunas={[
          ["ProdutoID", "Nº"], ["Descricao", "Descrição"], ["Codigos", "Códigos de barras (todos)"], ["Fabricante", "Fabricante"],
          ["Grupo", "Grupo"], ["Categoria", "Categoria"], ["Laboratorio", "Laboratório"], ["PrincipioAtivo", "Princípio ativo"],
          ["EstoqueMinimo", "Estoque mínimo"], ["Ativo", "Situação", (v) => (v === 1 || v === true ? "Ativo" : "Inativo")],
          ["CustoUnitario", "Custo unitário", moeda], ["CustoMedio", "Custo médio", moeda],
        ]} />
      )}
      {aba === "fornecedores" && (
        <Tabela rotulo="Fornecedores" linhas={dados.fornecedores} colunas={[
          ["FornecedorID", "Nº"], ["NomeFantasia", "Nome fantasia"], ["RazaoSocial", "Razão social"], ["CNPJ", "CNPJ"],
          ["Cidade", "Cidade"], ["UF", "UF"], ["Email", "E-mail"], ["Ativo", "Situação", (v) => (v === 1 || v === true ? "Ativo" : "Inativo")],
        ]} />
      )}
      {aba === "vendedores" && (
        <Tabela rotulo="Vendedores" linhas={dados.vendedores} colunas={[
          ["VendedorID", "Nº"], ["Nome", "Nome"], ["CPFMascarado", "CPF"], ["Email", "E-mail"],
          ["Ativo", "Situação", (v) => (v === 1 || v === true ? "Ativo" : "Inativo")],
        ]} />
      )}
      {aba === "lojas" && (
        <Tabela rotulo="Lojas" linhas={dados.lojas ?? []} colunas={[
          ["CodigoLoja", "Nº"], ["NomeLoja", "Loja"], ["RazaoSocial", "Razão social"], ["CNPJ", "CNPJ"],
          ["Endereco", "Endereço"], ["Numero", "Nº"], ["Bairro", "Bairro"], ["Cidade", "Cidade"], ["Estado", "UF"], ["Cep", "CEP"],
        ]} />
      )}
      {aba === "sngpc" && (
        <section aria-label="SNGPC">
          <p className="wd-meta">
            {dados.sngpc.length === 0 ? "Nenhuma prescrição de controlado registrada nesse envio." : `${dados.sngpc.length} prescrições registradas.`}
          </p>
        </section>
      )}
    </main>
  );
}
