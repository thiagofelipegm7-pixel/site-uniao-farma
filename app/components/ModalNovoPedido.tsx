"use client";

import { useEffect, useRef, useState } from "react";
import { FORMAS_PAGAMENTO_CLIENTE } from "../cliente-pedido";

type ItemCatalogoBusca = {
  slug: string;
  nome: string;
  precoCentavos: number;
  ean?: string;
};

type ItemNovoPedido = {
  chave: string;
  slug?: string;
  nome: string;
  quantidade: number;
  precoCentavos: number;
  ean?: string;
};

const BAIRROS_TAXA: ReadonlyArray<{ bairro: string; taxaCentavos: number }> = [
  { bairro: "Nações Unidas", taxaCentavos: 100 },
  { bairro: "Itacolomi", taxaCentavos: 200 },
  { bairro: "Vila Rica", taxaCentavos: 200 },
  { bairro: "General Carneiro", taxaCentavos: 200 },
  { bairro: "Vila São José", taxaCentavos: 200 },
  { bairro: "Valparaíso", taxaCentavos: 300 },
  { bairro: "Coqueiros", taxaCentavos: 400 },
  { bairro: "Ipê Amarelo", taxaCentavos: 500 },
];

const dinheiro = (centavos: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);

function parseReaisCentavos(texto: string): number | null {
  const limpo = texto.trim().replace(/^R\$\s*/i, "").replace(/\./g, "").replace(",", ".");
  if (!limpo) return null;
  const num = Number(limpo);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export default function ModalNovoPedido({
  aberto,
  aoFechar,
  aoCriar,
}: {
  aberto: boolean;
  aoFechar: () => void;
  aoCriar: (id: string, codigo: string) => void;
}) {
  const [modo, setModo] = useState<"casa" | "retirar">("casa");
  const [unidade, setUnidade] = useState<"nacoes" | "fatima" | "itacolomi">("nacoes");
  const [itens, setItens] = useState<ItemNovoPedido[]>([]);
  const [busca, setBusca] = useState("");
  const [resultados, setResultados] = useState<ItemCatalogoBusca[]>([]);
  const [buscando, setBuscando] = useState(false);

  const [avulsoAberto, setAvulsoAberto] = useState(false);
  const [avulsoNome, setAvulsoNome] = useState("");
  const [avulsoPreco, setAvulsoPreco] = useState("");
  const [avulsoQtd, setAvulsoQtd] = useState("1");
  const [avulsoEan, setAvulsoEan] = useState("");

  const [nomeCliente, setNomeCliente] = useState("");
  const [telefone, setTelefone] = useState("");
  const [bairro, setBairro] = useState("Nações Unidas");
  const [outroBairro, setOutroBairro] = useState("");
  const [taxaManual, setTaxaManual] = useState("");
  const [rua, setRua] = useState("");
  const [pagamento, setPagamento] = useState<(typeof FORMAS_PAGAMENTO_CLIENTE)[number]>("Pix");
  const [trocoTipo, setTrocoTipo] = useState<"sem" | "para">("sem");
  const [trocoParaTexto, setTrocoParaTexto] = useState("");
  const [comReceita, setComReceita] = useState(false);

  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const buscaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!aberto) return;
    setErro("");
    const timer = window.setTimeout(() => buscaRef.current?.focus(), 60);
    const aoEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !salvando) aoFechar();
    };
    window.addEventListener("keydown", aoEsc);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", aoEsc);
    };
  }, [aberto, salvando, aoFechar]);

  useEffect(() => {
    if (!aberto) return;
    const termo = busca.trim();
    if (termo.length < 2) {
      setResultados([]);
      setBuscando(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = window.setTimeout(async () => {
      setBuscando(true);
      try {
        const resp = await fetch(`/api/interno/pre-vendas/catalogo?q=${encodeURIComponent(termo)}`, {
          cache: "no-store",
          signal: ctrl.signal,
        });
        const dados = await resp.json().catch(() => null) as { ok?: boolean; itens?: ItemCatalogoBusca[] } | null;
        if (resp.ok && dados?.ok && Array.isArray(dados.itens)) {
          setResultados(dados.itens.slice(0, 8));
        } else {
          setResultados([]);
        }
      } catch {
        if (!ctrl.signal.aborted) setResultados([]);
      } finally {
        if (!ctrl.signal.aborted) setBuscando(false);
      }
    }, 180);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [aberto, busca]);

  if (!aberto) return null;

  const bairroSelecionado = BAIRROS_TAXA.find((b) => b.bairro === bairro);
  const taxaCentavos = modo === "retirar"
    ? 0
    : bairro === "__outro__"
    ? (parseReaisCentavos(taxaManual) ?? 0)
    : (bairroSelecionado?.taxaCentavos ?? 0);
  const subtotalCentavos = itens.reduce((soma, item) => soma + item.precoCentavos * item.quantidade, 0);
  const totalCentavos = subtotalCentavos + taxaCentavos;

  function adicionarDoCatalogo(prod: ItemCatalogoBusca) {
    setErro("");
    setItens((atual) => {
      const idx = atual.findIndex((x) => x.slug === prod.slug);
      if (idx >= 0) {
        return atual.map((x, i) => (i === idx ? { ...x, quantidade: Math.min(20, x.quantidade + 1) } : x));
      }
      return [...atual, { chave: prod.slug, slug: prod.slug, nome: prod.nome, quantidade: 1, precoCentavos: prod.precoCentavos, ean: prod.ean }];
    });
    setBusca("");
    setResultados([]);
    buscaRef.current?.focus();
  }

  function adicionarAvulso() {
    const nome = avulsoNome.replace(/\s+/g, " ").trim();
    const preco = parseReaisCentavos(avulsoPreco);
    const qtd = Math.max(1, Math.min(20, Number.parseInt(avulsoQtd, 10) || 1));
    const eanLimpo = avulsoEan.replace(/\D/g, "");
    if (nome.length < 2) {
      setErro("Informe o nome do produto avulso.");
      return;
    }
    if (!preco || preco < 1) {
      setErro("Informe um preço válido para o produto avulso (ex.: 19,90).");
      return;
    }
    setErro("");
    setItens((atual) => [
      ...atual,
      {
        chave: `avulso-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        nome,
        quantidade: qtd,
        precoCentavos: preco,
        ...(eanLimpo.length >= 6 && eanLimpo.length <= 14 ? { ean: eanLimpo } : {}),
      },
    ]);
    setAvulsoNome("");
    setAvulsoPreco("");
    setAvulsoQtd("1");
    setAvulsoEan("");
    setAvulsoAberto(false);
  }

  function alterarQtd(chave: string, delta: number) {
    setItens((atual) =>
      atual
        .map((x) => (x.chave === chave ? { ...x, quantidade: Math.min(20, x.quantidade + delta) } : x))
        .filter((x) => x.quantidade > 0),
    );
  }

  function limparFormulario() {
    setItens([]);
    setBusca("");
    setResultados([]);
    setNomeCliente("");
    setTelefone("");
    setRua("");
    setOutroBairro("");
    setTaxaManual("");
    setPagamento("Pix");
    setTrocoTipo("sem");
    setTrocoParaTexto("");
    setComReceita(false);
    setErro("");
  }

  async function salvarPedido(e: React.FormEvent) {
    e.preventDefault();
    if (itens.length === 0) {
      setErro("Adicione pelo menos 1 produto ao pedido.");
      buscaRef.current?.focus();
      return;
    }
    if (modo === "casa" && rua.trim().length < 3) {
      setErro("Informe a rua e o número para entrega.");
      return;
    }
    let trocoCentavos: number | undefined;
    if (modo === "casa" && pagamento === "Dinheiro") {
      if (trocoTipo === "sem") {
        trocoCentavos = 0;
      } else {
        const valorNota = parseReaisCentavos(trocoParaTexto);
        if (!valorNota || valorNota <= totalCentavos) {
          setErro(`Informe um valor de nota maior que o total (${dinheiro(totalCentavos)}) ou marque "Sem troco".`);
          return;
        }
        trocoCentavos = valorNota;
      }
    }

    setSalvando(true);
    setErro("");
    try {
      const bairroFinal = bairro === "__outro__" ? outroBairro.trim() : bairro;
      const resp = await fetch("/api/interno/pre-vendas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          unidade,
          modo,
          comReceita,
          taxaEntregaCentavos: taxaCentavos,
          itens: itens.map((item) => ({
            ...(item.slug ? { slug: item.slug } : {}),
            nome: item.nome,
            quantidade: item.quantidade,
            precoCentavos: item.precoCentavos,
            ...(item.ean ? { ean: item.ean } : {}),
          })),
          cliente: {
            nome: nomeCliente.trim(),
            telefone: telefone.trim(),
            ...(modo === "casa" ? { rua: rua.trim(), bairro: bairroFinal } : {}),
            pagamento,
            ...(trocoCentavos !== undefined ? { trocoCentavos } : {}),
          },
        }),
      });
      const dados = await resp.json().catch(() => null) as { ok?: boolean; id?: string; codigo?: string; mensagem?: string } | null;
      if (!resp.ok || !dados?.ok || !dados.id || !dados.codigo) {
        setErro(dados?.mensagem ?? "Não foi possível criar o pedido.");
        return;
      }
      limparFormulario();
      aoCriar(dados.id, dados.codigo);
    } catch {
      setErro("Falha de conexão ao criar o pedido. Tente novamente.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div
      className="pvenda-modal-fundo"
      role="dialog"
      aria-modal="true"
      aria-labelledby="novo-pedido-titulo"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !salvando) aoFechar();
      }}
    >
      <form className="pvenda-modal sep-novo-modal" onSubmit={(e) => void salvarPedido(e)}>
        <div className="sep-novo-topo">
          <div>
            <h2 id="novo-pedido-titulo">Criar novo pedido</h2>
            <p className="sep-detalhe-sub">O pedido entra direto em 1. Separar com etiqueta 80mm e envio ao DMaster.</p>
          </div>
          <button type="button" className="fila-chip" onClick={aoFechar} disabled={salvando}>
            Fechar
          </button>
        </div>

        {/* 1. Produtos */}
        <section className="sep-novo-secao">
          <label className="sep-novo-campo">
            <span>1. Produtos do pedido</span>
            <input
              ref={buscaRef}
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome ou código de barras (EAN)..."
              autoComplete="off"
            />
          </label>
          {buscando ? <p className="sep-novo-dica">Buscando no catálogo…</p> : null}
          {resultados.length > 0 ? (
            <ul className="sep-novo-resultados">
              {resultados.map((prod) => (
                <li key={prod.slug}>
                  <button type="button" className="sep-novo-resultado-btn" onClick={() => adicionarDoCatalogo(prod)}>
                    <span className="sep-novo-resultado-nome">
                      {prod.nome}
                      {prod.ean ? <small>EAN {prod.ean}</small> : null}
                    </span>
                    <strong>{dinheiro(prod.precoCentavos)}</strong>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="sep-novo-avulso-bar">
            <button type="button" className="sep-link-discreto" onClick={() => setAvulsoAberto((v) => !v)}>
              {avulsoAberto ? "Fechar item avulso" : "+ Adicionar produto fora do catálogo"}
            </button>
          </div>

          {avulsoAberto ? (
            <div className="sep-novo-avulso-box">
              <label className="sep-novo-campo">
                <span>Nome do produto</span>
                <input type="text" value={avulsoNome} onChange={(e) => setAvulsoNome(e.target.value)} placeholder="Ex.: Dipirona 1g" />
              </label>
              <div className="sep-novo-grade-3">
                <label className="sep-novo-campo">
                  <span>Preço (R$)</span>
                  <input type="text" inputMode="decimal" value={avulsoPreco} onChange={(e) => setAvulsoPreco(e.target.value)} placeholder="12,90" />
                </label>
                <label className="sep-novo-campo">
                  <span>Qtd</span>
                  <input type="number" min={1} max={20} value={avulsoQtd} onChange={(e) => setAvulsoQtd(e.target.value)} />
                </label>
                <label className="sep-novo-campo">
                  <span>EAN (opcional)</span>
                  <input type="text" inputMode="numeric" value={avulsoEan} onChange={(e) => setAvulsoEan(e.target.value)} placeholder="789..." />
                </label>
              </div>
              <button type="button" className="fila-chip is-ativo" onClick={adicionarAvulso}>
                Incluir na lista
              </button>
            </div>
          ) : null}

          {itens.length > 0 ? (
            <ul className="sep-novo-itens">
              {itens.map((item) => (
                <li key={item.chave} className="sep-novo-item-linha">
                  <div className="sep-novo-item-info">
                    <strong>{item.nome}</strong>
                    <small>{dinheiro(item.precoCentavos)} un.{item.ean ? ` · EAN ${item.ean}` : ""}</small>
                  </div>
                  <div className="sep-novo-item-qtd">
                    <button type="button" className="fila-chip" aria-label={`Diminuir ${item.nome}`} onClick={() => alterarQtd(item.chave, -1)}>−</button>
                    <span>{item.quantidade}</span>
                    <button type="button" className="fila-chip" aria-label={`Aumentar ${item.nome}`} onClick={() => alterarQtd(item.chave, 1)}>+</button>
                  </div>
                  <strong className="sep-novo-item-sub">{dinheiro(item.precoCentavos * item.quantidade)}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sep-novo-dica">Nenhum produto adicionado ainda.</p>
          )}
        </section>

        {/* 2. Entrega ou Retirada */}
        <section className="sep-novo-secao">
          <div className="sep-novo-grade-2">
            <div className="sep-novo-campo">
              <span>2. Como vai receber</span>
              <div className="sep-novo-pills" role="group" aria-label="Tipo de pedido">
                <button type="button" className={modo === "casa" ? "fila-chip is-ativo" : "fila-chip"} onClick={() => setModo("casa")}>
                  Entrega
                </button>
                <button type="button" className={modo === "retirar" ? "fila-chip is-ativo" : "fila-chip"} onClick={() => setModo("retirar")}>
                  Retirada na loja
                </button>
              </div>
            </div>
            <label className="sep-novo-campo">
              <span>Unidade</span>
              <select value={unidade} onChange={(e) => setUnidade(e.target.value as "nacoes" | "fatima" | "itacolomi")}>
                <option value="nacoes">Nações Unidas</option>
                <option value="fatima">Nossa Senhora de Fátima</option>
                <option value="itacolomi">Itacolomi</option>
              </select>
            </label>
          </div>

          {modo === "casa" ? (
            <div className="sep-novo-grade-2">
              <label className="sep-novo-campo">
                <span>Bairro (taxa automática)</span>
                <select value={bairro} onChange={(e) => setBairro(e.target.value)}>
                  {BAIRROS_TAXA.map((b) => (
                    <option key={b.bairro} value={b.bairro}>
                      {b.bairro} ({dinheiro(b.taxaCentavos)})
                    </option>
                  ))}
                  <option value="__outro__">Outro bairro (informar taxa)</option>
                </select>
              </label>
              <label className="sep-novo-campo">
                <span>Endereço (rua, número, complemento)</span>
                <input type="text" value={rua} onChange={(e) => setRua(e.target.value)} placeholder="Ex.: Rua Inglaterra, 162, apto 202" />
              </label>
            </div>
          ) : null}

          {modo === "casa" && bairro === "__outro__" ? (
            <div className="sep-novo-grade-2">
              <label className="sep-novo-campo">
                <span>Nome do bairro</span>
                <input type="text" value={outroBairro} onChange={(e) => setOutroBairro(e.target.value)} placeholder="Nome do bairro" />
              </label>
              <label className="sep-novo-campo">
                <span>Taxa de entrega (R$)</span>
                <input type="text" inputMode="decimal" value={taxaManual} onChange={(e) => setTaxaManual(e.target.value)} placeholder="0,00" />
              </label>
            </div>
          ) : null}
        </section>

        {/* 3. Cliente e Pagamento */}
        <section className="sep-novo-secao">
          <div className="sep-novo-grade-2">
            <label className="sep-novo-campo">
              <span>3. Nome do cliente</span>
              <input type="text" value={nomeCliente} onChange={(e) => setNomeCliente(e.target.value)} placeholder="Nome (opcional)" />
            </label>
            <label className="sep-novo-campo">
              <span>Celular / WhatsApp</span>
              <input type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} placeholder="(31) 99999-9999" />
            </label>
          </div>

          <div className="sep-novo-grade-2">
            <label className="sep-novo-campo">
              <span>Forma de pagamento</span>
              <select value={pagamento} onChange={(e) => setPagamento(e.target.value as (typeof FORMAS_PAGAMENTO_CLIENTE)[number])}>
                {FORMAS_PAGAMENTO_CLIENTE.map((forma) => (
                  <option key={forma} value={forma}>{forma}</option>
                ))}
              </select>
            </label>
            {modo === "casa" && pagamento === "Dinheiro" ? (
              <div className="sep-novo-campo">
                <span>Troco</span>
                <div className="sep-novo-pills">
                  <button type="button" className={trocoTipo === "sem" ? "fila-chip is-ativo" : "fila-chip"} onClick={() => setTrocoTipo("sem")}>
                    Sem troco
                  </button>
                  <button type="button" className={trocoTipo === "para" ? "fila-chip is-ativo" : "fila-chip"} onClick={() => setTrocoTipo("para")}>
                    Troco para…
                  </button>
                </div>
                {trocoTipo === "para" ? (
                  <input
                    type="text"
                    inputMode="decimal"
                    value={trocoParaTexto}
                    onChange={(e) => setTrocoParaTexto(e.target.value)}
                    placeholder="Valor da nota (ex.: 100,00)"
                  />
                ) : null}
              </div>
            ) : (
              <label className="sep-novo-check">
                <input type="checkbox" checked={comReceita} onChange={(e) => setComReceita(e.target.checked)} />
                <span>Pedido exige receita / controlado</span>
              </label>
            )}
          </div>

          {modo === "casa" && pagamento === "Dinheiro" ? (
            <label className="sep-novo-check">
              <input type="checkbox" checked={comReceita} onChange={(e) => setComReceita(e.target.checked)} />
              <span>Pedido exige receita / controlado</span>
            </label>
          ) : null}
        </section>

        {erro ? <p className="pvendas-erro" role="alert">{erro}</p> : null}

        <div className="sep-novo-rodape">
          <div className="sep-novo-totais">
            <span>Produtos: {dinheiro(subtotalCentavos)}</span>
            {modo === "casa" ? <span>Entrega: {dinheiro(taxaCentavos)}</span> : null}
            <strong>Total: {dinheiro(totalCentavos)}</strong>
          </div>
          <div className="pvendas-modal-acoes">
            <button type="button" className="pvendas-modal-voltar" onClick={aoFechar} disabled={salvando}>
              Cancelar
            </button>
            <button type="submit" className="sep-btn-principal" disabled={salvando}>
              {salvando ? "Criando pedido…" : "Criar pedido"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
