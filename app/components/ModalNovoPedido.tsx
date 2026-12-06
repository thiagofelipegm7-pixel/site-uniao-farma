"use client";

import { useEffect, useRef, useState } from "react";
import { FORMAS_PAGAMENTO_CLIENTE, telefoneLegivel, valorPagoDoPagamento } from "../cliente-pedido";
import { interpretarMensagemWhatsapp } from "../parser-pedido-whatsapp";
import type { PreVendaOperacional } from "./PreVendasPainel";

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
  pedidoEditando,
  textoInicialWhatsapp,
  aoFechar,
  aoCriar,
}: {
  aberto: boolean;
  pedidoEditando?: PreVendaOperacional | null;
  textoInicialWhatsapp?: string | null;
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
  const [whatsAberto, setWhatsAberto] = useState(false);
  const [whatsTexto, setWhatsTexto] = useState("");
  const [whatsProcessando, setWhatsProcessando] = useState(false);
  const [whatsAviso, setWhatsAviso] = useState("");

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
  const aoFecharRef = useRef(aoFechar);
  aoFecharRef.current = aoFechar;

  useEffect(() => {
    if (!aberto) return;
    setErro("");
    if (pedidoEditando) {
      setModo(pedidoEditando.modo);
      setUnidade(
        pedidoEditando.unidade === "fatima" || pedidoEditando.unidade === "itacolomi" ? pedidoEditando.unidade : "nacoes",
      );
      setItens(
        pedidoEditando.itens.map((it, idx) => ({
          chave: `edit-${idx}-${it.nome}`,
          nome: it.nome,
          quantidade: it.quantidade,
          precoCentavos: it.precoCentavos,
          ...(it.ean ? { ean: it.ean } : {}),
        })),
      );
      setNomeCliente(pedidoEditando.cliente?.nome ?? "");
      setTelefone(telefoneLegivel(pedidoEditando.cliente?.telefone ?? null));
      const endBruto = pedidoEditando.cliente?.endereco ?? "";
      const bairroAchado = BAIRROS_TAXA.find((b) =>
        endBruto.toLowerCase().endsWith(`, ${b.bairro.toLowerCase()}`) || endBruto.toLowerCase() === b.bairro.toLowerCase(),
      );
      if (bairroAchado) {
        setBairro(bairroAchado.bairro);
        const ruaLimpa = endBruto.replace(new RegExp(`,?\\s*${bairroAchado.bairro}$`, "i"), "").trim();
        setRua(ruaLimpa);
        setOutroBairro("");
        setTaxaManual("");
      } else if (pedidoEditando.modo === "casa" && (pedidoEditando.taxaEntregaCentavos ?? 0) > 0) {
        const porTaxa = BAIRROS_TAXA.find((b) => b.taxaCentavos === pedidoEditando.taxaEntregaCentavos);
        if (porTaxa) {
          setBairro(porTaxa.bairro);
          setRua(endBruto);
          setOutroBairro("");
          setTaxaManual("");
        } else {
          setBairro("__outro__");
          setRua(endBruto);
          setOutroBairro("");
          setTaxaManual(((pedidoEditando.taxaEntregaCentavos ?? 0) / 100).toFixed(2).replace(".", ","));
        }
      } else {
        setBairro("Nações Unidas");
        setRua(endBruto);
        setOutroBairro("");
        setTaxaManual("");
      }
      const pg = pedidoEditando.cliente?.pagamento ?? "";
      const formaAchada = FORMAS_PAGAMENTO_CLIENTE.find((f) => pg.toLowerCase().startsWith(f.toLowerCase())) ?? "Pix";
      setPagamento(formaAchada);
      const valorNota = valorPagoDoPagamento(pg);
      if (formaAchada === "Dinheiro" && valorNota) {
        setTrocoTipo("para");
        setTrocoParaTexto((valorNota / 100).toFixed(2).replace(".", ","));
      } else {
        setTrocoTipo("sem");
        setTrocoParaTexto("");
      }
      setComReceita(Boolean(pedidoEditando.alertasFarmacia?.receita));
      setBusca("");
      setResultados([]);
    } else {
      limparFormulario();
      if (textoInicialWhatsapp && textoInicialWhatsapp.trim().length >= 3) {
        setWhatsAberto(true);
        setWhatsTexto(textoInicialWhatsapp);
        void preencherDoWhatsapp(textoInicialWhatsapp);
      }
    }
    const timer = window.setTimeout(() => buscaRef.current?.focus(), 60);
    return () => window.clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, pedidoEditando, textoInicialWhatsapp]);

  useEffect(() => {
    if (!aberto) return;
    const aoEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !salvando) aoFecharRef.current();
    };
    window.addEventListener("keydown", aoEsc);
    return () => window.removeEventListener("keydown", aoEsc);
  }, [aberto, salvando]);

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
    setWhatsAberto(false);
    setWhatsTexto("");
    setWhatsAviso("");
    setErro("");
  }

  async function preencherDoWhatsapp(textoParam?: string) {
    const texto = (textoParam ?? whatsTexto).trim();
    if (texto.length < 3) return;
    setWhatsProcessando(true);
    setWhatsAviso("");
    setErro("");
    try {
      const parsed = interpretarMensagemWhatsapp(texto);
      if (parsed.nomeCliente) setNomeCliente(parsed.nomeCliente);
      if (parsed.modo) setModo(parsed.modo);
      if (parsed.bairro) setBairro(parsed.bairro);
      if (parsed.rua) setRua(parsed.rua);
      if (parsed.telefone) setTelefone(parsed.telefone);
      if (parsed.pagamento) setPagamento(parsed.pagamento);
      if (parsed.trocoTipo) setTrocoTipo(parsed.trocoTipo);
      if (parsed.trocoParaTexto) setTrocoParaTexto(parsed.trocoParaTexto);
      if (parsed.comReceita) setComReceita(true);

      const naoAchados: string[] = [];
      let adicionados = 0;
      if (parsed.itens.length > 0) {
        const buscas = await Promise.all(
          parsed.itens.map(async (cand) => {
            try {
              const resp = await fetch(`/api/interno/pre-vendas/catalogo?q=${encodeURIComponent(cand.termo)}`, { cache: "no-store" });
              const dados = await resp.json().catch(() => null) as { ok?: boolean; itens?: ItemCatalogoBusca[] } | null;
              const primeiro = resp.ok && dados?.ok && Array.isArray(dados.itens) ? dados.itens[0] ?? null : null;
              return { cand, primeiro };
            } catch {
              return { cand, primeiro: null };
            }
          }),
        );
        const novos: ItemNovoPedido[] = [];
        for (const { cand, primeiro } of buscas) {
          if (primeiro) {
            novos.push({
              chave: primeiro.slug,
              slug: primeiro.slug,
              nome: primeiro.nome,
              quantidade: cand.quantidade,
              precoCentavos: primeiro.precoCentavos,
              ...(primeiro.ean ? { ean: primeiro.ean } : {}),
            });
            adicionados++;
          } else {
            naoAchados.push(`${cand.quantidade}× ${cand.termo}`);
          }
        }
        if (novos.length > 0) {
          setItens((atual) => {
            const mapa = new Map(atual.map((x) => [x.chave, x]));
            for (const n of novos) {
              const existente = mapa.get(n.chave);
              if (existente) {
                mapa.set(n.chave, { ...existente, quantidade: Math.min(20, existente.quantidade + n.quantidade) });
              } else {
                mapa.set(n.chave, n);
              }
            }
            return Array.from(mapa.values());
          });
        }
      }

      const resumo: string[] = [];
      if (adicionados > 0) resumo.push(`${adicionados} produto(s) adicionados`);
      if (parsed.rua || parsed.bairro) resumo.push("endereço preenchido");
      if (parsed.pagamento) resumo.push(`pagamento: ${parsed.pagamento}`);
      if (naoAchados.length > 0) resumo.push(`não encontrados no catálogo: ${naoAchados.join(", ")}`);
      setWhatsAviso(resumo.length > 0 ? `✓ ${resumo.join(" · ")}` : "Nenhum dado reconhecido automaticamente. Preencha manualmente abaixo.");
    } finally {
      setWhatsProcessando(false);
    }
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
      const editando = Boolean(pedidoEditando);
      const resp = await fetch("/api/interno/pre-vendas", {
        method: editando ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editando && pedidoEditando ? { acao: "editar", id: pedidoEditando.id } : {}),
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
      const idFinal = dados?.id ?? pedidoEditando?.id;
      const codigoFinal = dados?.codigo ?? pedidoEditando?.codigo;
      if (!resp.ok || !dados?.ok || !idFinal || !codigoFinal) {
        setErro(dados?.mensagem ?? (editando ? "Não foi possível salvar as alterações." : "Não foi possível criar o pedido."));
        return;
      }
      limparFormulario();
      aoCriar(idFinal, codigoFinal);
    } catch {
      setErro("Falha de conexão ao salvar o pedido. Tente novamente.");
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
            <h2 id="novo-pedido-titulo">{pedidoEditando ? `Editar pedido #${pedidoEditando.codigo}` : "Criar novo pedido"}</h2>
            <p className="sep-detalhe-sub">
              {pedidoEditando
                ? "Altere produtos, endereço, pagamento ou troco sem precisar cancelar o pedido."
                : "Entra direto na fila com etiqueta 80mm e lançamento no DMaster."}
            </p>
          </div>
          <button type="button" className="sep-novo-fechar" onClick={aoFechar} disabled={salvando} aria-label="Fechar">
            ✕
          </button>
        </div>

        <div className="sep-novo-corpo">
        {!pedidoEditando ? (
          <section className="sep-novo-secao sep-novo-whats-box">
            <div className="sep-novo-whats-topo">
              <strong>Colar pedido do WhatsApp (automático)</strong>
              <button type="button" className="sep-link-discreto" onClick={() => setWhatsAberto((v) => !v)}>
                {whatsAberto ? "Ocultar" : "Abrir campo"}
              </button>
            </div>
            {whatsAberto ? (
              <>
                <textarea
                  className="sep-novo-whats-textarea"
                  rows={3}
                  value={whatsTexto}
                  onChange={(e) => setWhatsTexto(e.target.value)}
                  placeholder="Cole a mensagem do cliente (ex.: Oi, manda 2 dipirona 1g e 1 dorflex na Rua Inglaterra, 162, Nações Unidas, dinheiro troco pra 50)"
                />
                <div className="sep-novo-whats-acoes">
                  <button
                    type="button"
                    className="fila-chip is-ativo"
                    disabled={whatsProcessando || whatsTexto.trim().length < 3}
                    onClick={() => void preencherDoWhatsapp()}
                  >
                    {whatsProcessando ? "Preenchendo…" : "Preencher automático"}
                  </button>
                  {whatsAviso ? <span className="sep-novo-dica">{whatsAviso}</span> : null}
                </div>
              </>
            ) : null}
          </section>
        ) : null}

        {/* 1. Produtos */}
        <section className="sep-novo-secao">
          <h3 className="sep-novo-secao-titulo"><span className="sep-novo-passo">1</span> Produtos do pedido</h3>
          <label className="sep-novo-campo">
            <span className="pvendas-sr">Buscar produto</span>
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
          <h3 className="sep-novo-secao-titulo"><span className="sep-novo-passo">2</span> Entrega ou retirada</h3>
          <div className="sep-novo-grade-2">
            <div className="sep-novo-campo">
              <span>Como vai receber</span>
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
          <h3 className="sep-novo-secao-titulo"><span className="sep-novo-passo">3</span> Cliente e pagamento</h3>
          <div className="sep-novo-grade-2">
            <label className="sep-novo-campo">
              <span>Nome do cliente</span>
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
        </div>

        <div className="sep-novo-rodape">
          <div className="sep-novo-totais">
            <span>Produtos: {dinheiro(subtotalCentavos)}</span>
            {modo === "casa" ? <span>Entrega: {dinheiro(taxaCentavos)}</span> : null}
            <strong>Total: {dinheiro(totalCentavos)}</strong>
          </div>
          <div className="sep-novo-rodape-acoes">
            <button type="button" className="sep-novo-cancelar" onClick={aoFechar} disabled={salvando}>
              Cancelar
            </button>
            <button type="submit" className="sep-novo-salvar" disabled={salvando}>
              {salvando ? "Salvando…" : pedidoEditando ? "Salvar alterações" : "Criar pedido"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
