"use client";

import IconeAlternar from "./IconeAlternar";
import FileDrop from "./FileDrop";
import { subcategoriaDe, subcategoriasDe } from "../subcategorias";
import FiltroCategorias from "./FiltroCategorias";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { candidatosDoArraste } from "../fotos-arrastar";
import { CATEGORIAS_VALIDAS } from "../categoria-override";
import { chaveDoNome } from "../nomes-corrigidos";
import { nomeDeExibicao } from "../nome-exibicao";
import { prepararFoto } from "./preparar-foto";
import PainelCatalogo from "./PainelCatalogo";
import { FotosExtras } from "./ColecoesPainel";
import VariacoesPainel from "./VariacoesPainel";
import { filtrarLinhas, resumirFotos, ROTULOS_PENDENCIA, temPendencia, type Pendencia, type FiltroFotos, type LinhaFoto, type Reconciliacao, type ResumoFotos } from "../fotos-painel";
import "../metrics-polish.css";
import "./painel-fotos.css";

type Linha = [string, string, string, string, number, number, number, number, number, string, number, number?, number?];
type LinhaPainel = LinhaFoto & { sistemaRestrito?: boolean };
type Resposta = { ok: boolean; erro?: string; geradoEm: string | null; resumo: ResumoFotos; reconciliacao?: Reconciliacao; categorias: string[]; pendentes?: string[]; removidas?: string[]; publicacaoRapida?: boolean; nomes?: Record<string, { nome: string; por: string; quando: string }>; controlados?: Record<string, { estado: "sim" | "nao"; por: string; quando: string }>; categoriasOverride?: Record<string, { categoria: string; por: string; quando: string }>; marcasOverride?: Record<string, { marca: string; por: string; quando: string }>; palavrasOverride?: Record<string, { palavras: string; fonte: string; por: string; quando: string }>; comDescricao?: string[]; descricoes?: Record<string, { t: string; o: string; f?: string }>; descricoesOverride?: Record<string, { texto: string; fonte: string | null; por: string; quando: string }>; mudancas?: { q: string; t: string; n: string; c: string; de?: number; para?: number }[]; alteracoes?: { tipo: string; titulo: string; acao: string; anterior: string | null; novo: string | null; por: string; quando: string }[]; linhas: Linha[] };

const CHAVE_MARCAS = "uf_fotos_ok";
const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const POR_PAGINA = 36;

function paraLinha(l: Linha): LinhaPainel {
  return { ean: l[0], nome: l[1], lab: l[2], classe: l[3], estoque: l[4], preco: l[5], valor: l[6], controlado: l[7] === 1, antimicrobiano: l[8] === 1, categoria: l[9], noSite: l[10] === 1, ...(l[11] === 1 ? { semCodigo: true } : {}), ...(l[12] === 1 ? { sistemaRestrito: true } : {}) };
}

/** Arquivo do computador ou imagem arrastada de outro site (o navegador só manda o endereço e o HTML dela). */
function arrastoDeImagem(dt: DataTransfer): boolean {
  return dt.types.includes("Files") || dt.types.includes("text/uri-list") || dt.types.includes("text/html");
}

function origemDoArraste(dt: DataTransfer): File | string[] | undefined {
  const arquivo = [...(dt.files ?? [])].find((f) => f.type.startsWith("image/"));
  if (arquivo) return arquivo;
  const enderecos = candidatosDoArraste({ uriList: dt.getData("text/uri-list"), html: dt.getData("text/html"), texto: dt.getData("text/plain") });
  return enderecos.length > 0 ? enderecos : undefined;
}

type Envio = "enviando" | "enviada" | "erro";

type Ordem = "nome" | "estoque" | "categoria";

/** Mostra como as contagens fecham: o que o PC tem, o que o site lista e o que este painel conta. */
function ContasFecham({ c }: { c: Reconciliacao }) {
  const pt = (n: number) => n.toLocaleString("pt-BR");
  const diferenca = c.listadosNoSite !== null ? c.noSite - c.listadosNoSite : 0;
  return (
    <details className="pf-contas">
      <summary>Por que {pt(c.pc)} no PC, {pt(c.listadosNoSite ?? c.noSite)} no site e {pt(c.aVendaNoPainel)} aqui?</summary>
      <ul>
        <li><b>{pt(c.pc)}</b> linhas no PC.</li>
        <li>− <b>{pt(c.servicos)}</b> serviços (taxa de entrega, aferição, xerox, manipulação): não são produto.</li>
        <li>− <b>{pt(c.semPreco)}</b> sem preço de venda no PC: não vão ao site até ganharem preço.</li>
        <li>− <b>{pt(c.repetidos)}</b> repetidos (mesmo nome, laboratório e preço): o site mostra um só.</li>
        <li>= <b>{pt(c.noSite)}</b> produtos no site{c.listadosNoSite !== null ? <> (a lista do site mostra <b>{pt(c.listadosNoSite)}</b>{diferenca !== 0 ? `, diferença de ${pt(Math.abs(diferenca))} por regras de nome e laboratório` : ""})</> : null}.</li>
        <li>Este painel conta <b>{pt(c.noPainel)}</b> linhas: tira {pt(c.bijuterias)} bijuterias e junta {pt(c.codigosRepetidos)} itens que repetem o código de barras (a foto é guardada por código). Dessas, {pt(c.semPrecoNoPainel)} estão sem preço no PC e ficam em &ldquo;Fora do site&rdquo;. Sobram <b>{pt(c.aVendaNoPainel)}</b> &ldquo;à venda no site&rdquo;.</li>
      </ul>
    </details>
  );
}

export default function PainelFotos({ modo = "completo", titulo = "Produtos", descricao = "Estoque do PC, fotos e ajustes do que aparece no site.", nivel = 1 }: { /** "produtos": estoque, nome, categoria (sem foto). "fotos": só foto. "completo": tudo. */ modo?: "completo" | "produtos" | "fotos"; titulo?: string; descricao?: string; /** 1 = h1 (página própria); 2 = h2 (dentro de uma aba). */ nivel?: 1 | 2 } = {}) {
  const mostraFotos = modo !== "produtos";
  const mostraGestao = modo !== "fotos";
  // Último resultado guardado neste navegador: a tela abre com ele na hora e atualiza em seguida.
  const CHAVE_CACHE = "pf-produtos-cache-v1";
  // Lido só depois de montar (no servidor não há localStorage, e ler na renderização causaria erro de hidratação).
  const [dados, setDados] = useState<Resposta | null>(null);
  const [montado, setMontado] = useState(false);
  useEffect(() => {
    setMontado(true);
  }, []);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState(false);
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("");
  const [subcategoria, setSubcategoria] = useState("");
  const [estoque, setEstoque] = useState<FiltroFotos["estoque"]>("");
  const [fotos, setFotos] = useState<FiltroFotos["fotos"]>(modo === "produtos" ? "" : "faltam");
  const [tipo, setTipo] = useState<FiltroFotos["tipo"]>("");
  const [pendencia, setPendencia] = useState<Pendencia>("");
  const [filtroMudanca, setFiltroMudanca] = useState("");
  const [sugestaoIA, setSugestaoIA] = useState<{ ean: string; carregando: boolean; msg: string; categoria?: string } | null>(null);
  const [descricoesAgora, setDescricoesAgora] = useState<Record<string, { texto: string; fonte: string } | null>>({});
  const [ordem, setOrdem] = useState<Ordem>("estoque");
  const [pagina, setPagina] = useState(1);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [envios, setEnvios] = useState<Record<string, Envio>>({});
  // Linha sobre a qual o arquivo está sendo arrastado (computador).
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [aviso, setAviso] = useState("");
  const [configAberto, setConfigAberto] = useState(false);
  const [produtoConfig, setProdutoConfig] = useState<string | null>(null);
  /** Confirmar: mostra "✓ Salvo" por um instante antes de fechar. */
  const [salvoAgora, setSalvoAgora] = useState(false);
  /** Linha do produto que acabou de ser salva: pisca uma vez ao voltar para a lista. */
  const [piscaEan, setPiscaEan] = useState<string | null>(null);
  /** Distância do botão que abriu o pop-up até o centro da tela: o pop-up nasce dali. */
  const [origemConfig, setOrigemConfig] = useState<{ bx: number; by: number } | null>(null);
  const [excluindo, setExcluindo] = useState<string | null>(null);
  // Quem está mexendo: fica registrado no histórico (foto e nome). Guardado só neste aparelho.
  const [por, setPor] = useState("");
  const [editandoNome, setEditandoNome] = useState<string | null>(null);
  const [textoNome, setTextoNome] = useState("");
  const [nomesAgora, setNomesAgora] = useState<Record<string, string | null>>({});
  const [palavrasAgora, setPalavrasAgora] = useState<Record<string, string>>({});
  const [palavrasMapa, setPalavrasMapa] = useState<Record<string, { palavras: string; fonte: string }>>({});
  const [marcasAgora, setMarcasAgora] = useState<Record<string, string | null>>({});
  const [selecionando, setSelecionando] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [destinoLote, setDestinoLote] = useState("");
  const [movendoLote, setMovendoLote] = useState(false);
  const [controladosAgora, setControladosAgora] = useState<Record<string, "auto" | "sim" | "nao">>({});
  const [categoriasAgora, setCategoriasAgora] = useState<Record<string, string>>({});
  const [removidasAgora, setRemovidasAgora] = useState<Set<string>>(new Set());
  const [copiado, setCopiado] = useState<string | null>(null);
  // Linha escolhida com um toque: recebe a imagem colada (Ctrl+V).
  const [alvoColar, setAlvoColar] = useState<string | null>(null);
  const colarRef = useRef<(dt: DataTransfer) => void>(() => undefined);
  const soltarRef = useRef<(ean: string | null, dt: DataTransfer) => void>(() => undefined);

  const carregar = useCallback(async () => {
    setErro(false);
    setAtualizando(true);
    try {
      const r = await fetch("/api/interno/fotos", { cache: "no-store" });
      // Sessão vencida: o servidor responde com a tela de entrada (HTML). Leva para entrar de novo e volta para cá.
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        window.location.assign(`/interno/entrar?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const j = (await r.json()) as Resposta;
      if (!r.ok || !j.ok) throw new Error("falha");
      setDados(j);
      try {
        window.localStorage.setItem(CHAVE_CACHE, JSON.stringify(j));
      } catch {
        // sem espaço ou armazenamento bloqueado: segue sem cache
      }
    } catch {
      setErro(true);
    } finally {
      setAtualizando(false);
    }
  }, []);

  // Filtros e página lembrados na sessão: ao voltar para a tela, continua de onde parou.
  const CHAVE_SESSAO = "pf-produtos-sessao-v1";
  const sessaoLida = useRef(false);
  useEffect(() => {
    try {
      const guardado = window.sessionStorage.getItem(CHAVE_SESSAO);
      if (guardado) {
        const v = JSON.parse(guardado) as { busca?: string; categoria?: string; subcategoria?: string; fotos?: string; tipo?: string; ordem?: string; pagina?: number; scroll?: number };
        if (typeof v.busca === "string") setBusca(v.busca);
        if (typeof v.categoria === "string") setCategoria(v.categoria);
        if (typeof v.subcategoria === "string") setSubcategoria(v.subcategoria);
        if (typeof v.tipo === "string") setTipo(v.tipo as FiltroFotos["tipo"]);
        if (typeof v.ordem === "string") setOrdem(v.ordem as Ordem);
        if (typeof v.pagina === "number") setPagina(v.pagina);
        if (typeof v.scroll === "number") window.setTimeout(() => window.scrollTo(0, v.scroll ?? 0), 300);
      }
    } catch {
      // sessão sem dados guardados: começa do zero
    }
    sessaoLida.current = true;
  }, [modo]);
  useEffect(() => {
    if (!sessaoLida.current) return;
    try {
      window.sessionStorage.setItem(CHAVE_SESSAO, JSON.stringify({ busca, categoria, subcategoria, tipo, ordem, pagina, scroll: window.scrollY }));
    } catch {
      // armazenamento indisponível: segue sem lembrar
    }
  }, [busca, categoria, subcategoria, tipo, ordem, pagina]);

  // Palavras de busca: carregadas depois da lista, em segundo plano (pesam bem mais que o resto).
  const temDados = dados !== null;
  useEffect(() => {
    if (!temDados) return;
    let vivo = true;
    fetch("/api/interno/fotos/palavras", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { ok?: boolean; palavras?: Record<string, { palavras: string; fonte: string }> } | null) => {
        if (vivo && j?.ok && j.palavras) setPalavrasMapa(j.palavras);
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [temDados]);

  useEffect(() => {
    try {
      const guardado = window.localStorage.getItem(CHAVE_CACHE);
      if (guardado) setDados(JSON.parse(guardado) as Resposta);
    } catch {
      // sem cache: segue com o carregamento normal
    }
  }, []);

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- carga inicial do painel e das marcações guardadas neste navegador */
    void carregar();
    // Vindo da tela inicial (?q=nome ou código): já abre buscando, entre todos os produtos.
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) {
      setBusca(q.slice(0, 80));
      setFotos("");
      setEstoque("");
    }
    try {
      setPor(window.localStorage.getItem("uf_revisao_nome") ?? "");
    } catch {
      // sem armazenamento
    }
    try {
      const salvo = JSON.parse(window.localStorage.getItem(CHAVE_MARCAS) || "[]");
      if (Array.isArray(salvo)) setMarcados(new Set(salvo.filter((x): x is string => typeof x === "string")));
    } catch {
      // sem armazenamento: as marcações só não ficam guardadas
    }
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [carregar]);

  useEffect(() => {
    // Ouve o arraste na página inteira, já na fase de captura: assim o navegador nunca abre a imagem (nem sai do painel),
    // seja qual for o elemento sob o mouse. A linha do produto é achada pelo ponto onde o arquivo foi solto.
    if (!mostraFotos) return undefined;
    const linhaDe = (alvo: EventTarget | null) => (alvo instanceof Element ? (alvo.closest<HTMLElement>("tr[data-ean]")?.dataset.ean ?? null) : null);
    const sobre = (e: DragEvent) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
      setArrastando(linhaDe(e.target));
    };
    const saiu = (e: DragEvent) => {
      if (!e.relatedTarget) setArrastando(null);
    };
    const solta = (e: DragEvent) => {
      // Fotos extras do cartão têm o próprio arraste: deixa o evento chegar até ele.
      if (e.target instanceof Element && e.target.closest(".colecoes-extras")) return;
      e.preventDefault();
      e.stopPropagation();
      setArrastando(null);
      if (e.dataTransfer) soltarRef.current(linhaDe(e.target), e.dataTransfer);
    };
    window.addEventListener("dragover", sobre, true);
    window.addEventListener("dragleave", saiu, true);
    window.addEventListener("drop", solta, true);
    const cola = (e: ClipboardEvent) => {
      if (!e.clipboardData || (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return;
      e.preventDefault();
      colarRef.current(e.clipboardData);
    };
    window.addEventListener("paste", cola);
    return () => {
      window.removeEventListener("paste", cola);
      window.removeEventListener("dragover", sobre, true);
      window.removeEventListener("dragleave", saiu, true);
      window.removeEventListener("drop", solta, true);
    };
  }, [mostraFotos]);

  const pendentes = useMemo(() => new Set(dados?.pendentes ?? []), [dados]);
  // Fotos já publicadas no site (arquivo fixo). As enviadas e ainda não publicadas já aparecem na loja, então contam como "com foto".
  const publicadas = useMemo(() => new Set((dados?.linhas ?? []).filter((l) => l[10] === 1).map((l) => l[0])), [dados]);
  // Voltou para a aba (ou o iPhone restaurou a página): atualiza a lista, que mudou enquanto estava fora (fotos publicadas, estoque).
  useEffect(() => {
    let ultimo = Date.now();
    const atualizar = () => {
      if (Date.now() - ultimo < 30_000) return;
      ultimo = Date.now();
      void carregar();
    };
    const visivel = () => {
      if (document.visibilityState === "visible") atualizar();
    };
    document.addEventListener("visibilitychange", visivel);
    window.addEventListener("pageshow", atualizar);
    return () => {
      document.removeEventListener("visibilitychange", visivel);
      window.removeEventListener("pageshow", atualizar);
    };
  }, [carregar]);

  const linhas = useMemo(() => {
    const feitas = new Set([...pendentes, ...Object.entries(envios).filter(([, v]) => v === "enviada").map(([k]) => k)]);
    // Foto tirada pelo painel e ainda não removida do arquivo do site: já não vale (volta a "falta foto"), a não ser que tenha mandado outra depois.
    const tiradas = new Set([...(dados?.removidas ?? []), ...removidasAgora]);
    return (dados ? dados.linhas.map(paraLinha) : []).map((l) => {
      if (feitas.has(l.ean)) return { ...l, noSite: true };
      return tiradas.has(l.ean) ? { ...l, noSite: false } : l;
    });
  }, [dados, pendentes, envios, removidasAgora]);
  const comDescricao = useMemo(() => new Set(dados?.comDescricao ?? []), [dados]);
  const resumo = useMemo(() => resumirFotos(linhas), [linhas]);
  const filtradas = useMemo(() => {
    // Buscando por nome ou código: mostra o produto mesmo que já tenha foto (para trocar).
    const lista = filtrarLinhas(linhas, { busca, categoria, estoque, fotos: busca.trim() || pendencia ? "" : fotos, tipo, marcados }).filter((l) => !pendencia || temPendencia(l, pendencia, contextoPendencia(l))).filter((l) => !subcategoria || subcategoriaDe(l.nome, l.categoria) === subcategoria);
    const comparar: Record<Ordem, (a: LinhaFoto, b: LinhaFoto) => number> = {
      estoque: (a, b) => b.estoque - a.estoque,
      nome: (a, b) => a.nome.localeCompare(b.nome, "pt-BR"),
      categoria: (a, b) => a.categoria.localeCompare(b.categoria, "pt-BR") || b.estoque - a.estoque,
    };
    return [...lista].sort(comparar[ordem]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- contextoPendencia lê dados, marcasAgora e nomesAgora, listados abaixo
  }, [linhas, busca, categoria, subcategoria, estoque, fotos, tipo, marcados, ordem, pendencia, dados, marcasAgora, nomesAgora]);

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  // Trocar de página: depois que a nova página aparece, a tela vai para o primeiro card dela (posição fixa na janela).
  const rolarAposPagina = useRef(false);
  function irPagina(n: number) {
    rolarAposPagina.current = true;
    setPagina(n);
  }
  useEffect(() => {
    if (!rolarAposPagina.current) return;
    rolarAposPagina.current = false;
    const c = document.querySelector<HTMLElement>(".pf-grade > .pf-card");
    if (!c) return;
    const y = c.getBoundingClientRect().top + window.scrollY - Math.max(90, Math.round(window.innerHeight * 0.36));
    window.scrollTo({ top: y, behavior: "smooth" });
  }, [pagina]);

  const paginaAtual = Math.min(pagina, totalPaginas);
  const visiveis = filtradas.slice((paginaAtual - 1) * POR_PAGINA, paginaAtual * POR_PAGINA);
  // Renderização em partes: os primeiros cards aparecem já; o restante da página entra logo depois.
  const [quantosMostrar, setQuantosMostrar] = useState(12);
  useEffect(() => {
    setQuantosMostrar(12);
    const t = window.setTimeout(() => setQuantosMostrar(POR_PAGINA), 120);
    return () => window.clearTimeout(t);
  }, [paginaAtual, busca, categoria, subcategoria, fotos, tipo, ordem]);
  const visiveisAgora = visiveis.slice(0, quantosMostrar);

  function marcar(ean: string, ligado: boolean) {
    setMarcados((antes) => {
      const novo = new Set(antes);
      if (ligado) novo.add(ean);
      else novo.delete(ean);
      try {
        window.localStorage.setItem(CHAVE_MARCAS, JSON.stringify([...novo]));
      } catch {
        // sem armazenamento
      }
      return novo;
    });
  }

  /** Imagem arrastada de outro site: tenta cada endereço (data: aqui mesmo; https pelo servidor) até um abrir. */
  async function imagemDaWeb(enderecos: string[]): Promise<Blob | null> {
    for (const url of enderecos) {
      try {
        if (url.startsWith("data:")) {
          const [cab, dados] = url.split(",");
          const bytes = Uint8Array.from(atob(dados), (c) => c.charCodeAt(0));
          return new Blob([bytes], { type: cab.slice(5).split(";")[0] });
        }
        const r = await fetch("/api/interno/fotos/baixar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }), signal: AbortSignal.timeout(20_000) });
        if (r.ok) return await r.blob();
      } catch {
        // tenta o próximo endereço
      }
    }
    return null;
  }

  async function enviarFoto(l: LinhaFoto, origem: File | Blob | string[] | undefined) {
    if (!origem) return;
    setEnvios((e) => ({ ...e, [l.ean]: "enviando" }));
    let etapa = "origem";
    try {
      const arquivo = Array.isArray(origem) ? await imagemDaWeb(origem) : origem;
      if (!arquivo || (arquivo.type && !arquivo.type.startsWith("image/"))) throw new Error("origem");
      etapa = "preparar";
      const imagem = await prepararFoto(arquivo);
      etapa = "envio";
      const r = await fetch("/api/interno/fotos/enviar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ean: l.ean, nome: l.nome, imagem, por: por.trim() }), signal: AbortSignal.timeout(45_000) });
      // Sessão vencida: o servidor manda para a tela de entrada (HTML) em vez de responder o envio.
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        etapa = "sessao";
        throw new Error("sessao");
      }
      const j = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string } | null;
      if (!r.ok || !j?.ok) {
        etapa = j?.erro ?? `http_${r.status}`;
        throw new Error("envio");
      }
      setEnvios((e) => ({ ...e, [l.ean]: "enviada" }));
      setAviso("");
    } catch (erro) {
      setEnvios((e) => ({ ...e, [l.ean]: "erro" }));
      if (etapa === "envio" && erro instanceof Error && (erro.name === "TimeoutError" || erro.name === "TypeError")) etapa = "TimeoutError"; // sem rede ou lento demais
      const motivo: Record<string, string> = {
        origem: Array.isArray(origem) ? "Não consegui baixar essa imagem do site (alguns sites bloqueiam). Salve a imagem no computador e arraste o arquivo, ou use \"Enviar foto\"." : "Esse arquivo não parece ser uma imagem. Use JPG, PNG ou WebP.",
        preparar: "O navegador não conseguiu abrir essa imagem. Salve de novo como JPG ou PNG e tente outra vez.",
        sessao: "Sua sessão no painel venceu. Recarregue a página (F5), entre de novo e envie a foto outra vez.",
        imagem_invalida: "A imagem ficou grande demais para enviar. Tente uma foto menor.",
        formato_invalido: "Formato de imagem não aceito. Use JPG, PNG ou WebP.",
        sem_banco: "O banco do site não respondeu. Tente de novo em instantes.",
        TimeoutError: "A conexão está lenta ou caiu. Confira a internet e tente de novo.",
      };
      setAviso(motivo[etapa] ?? `Não consegui enviar a foto (${etapa}). Tente de novo; se repetir, me avise com esse código.`);
    }
  }

  useEffect(() => {
    soltarRef.current = (ean, dt) => {
      if (!ean) {
        setAviso("Solte a imagem em cima da linha do produto que falta foto.");
        return;
      }
      const l = linhas.find((x) => x.ean === ean);
      if (!l) return;
      const origem = origemDoArraste(dt);
      if (!origem) {
        setAviso(`Não consegui ler essa imagem (o navegador mandou: ${[...dt.types].join(", ") || "nada"}). Salve a imagem no computador e arraste o arquivo, ou use "Enviar foto".`);
        return;
      }
      setAviso(dt.files && [...dt.files].filter((f) => f.type.startsWith("image/")).length > 1 ? "Você soltou mais de uma foto: enviei só a primeira. Solte uma foto por produto." : "");
      void enviarFoto(l, origem);
    };
  });

  useEffect(() => {
    colarRef.current = (dt) => {
      const l = alvoColar ? linhas.find((x) => x.ean === alvoColar) : undefined;
      if (!l) {
        setAviso("Para colar, toque primeiro na linha do produto e depois use Ctrl+V.");
        return;
      }
      const origem = origemDoArraste(dt);
      if (!origem) {
        setAviso("Não achei imagem para colar. Clique com o botão direito na imagem, escolha \"Copiar imagem\" e cole aqui com Ctrl+V.");
        return;
      }
      setAviso("");
      void enviarFoto(l, origem);
    };
  });

  async function removerFoto(l: LinhaFoto) {
    if (!window.confirm(`Tirar a foto de "${l.nome}"? A loja volta a mostrar a imagem neutra.`)) return;
    try {
      const r = await fetch("/api/interno/fotos/remover", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ean: l.ean, nome: l.nome, por: por.trim() }) });
      const j = (await r.json().catch(() => null)) as { ok?: boolean } | null;
      if (!r.ok || !j?.ok) throw new Error("remover");
      setRemovidasAgora((antes) => new Set(antes).add(l.ean));
      setEnvios((e) => {
        const novo = { ...e };
        delete novo[l.ean];
        return novo;
      });
      setAviso("");
    } catch {
      setAviso("Não consegui tirar a foto agora. Tente de novo.");
    }
  }

  function guardarPor(v: string) {
    setPor(v);
    try {
      window.localStorage.setItem("uf_revisao_nome", v);
    } catch {
      // sem armazenamento
    }
  }

  /** Nome que o cliente lê hoje: o corrigido no painel (se houver) ou o automático. */
  function nomeAtual(l: LinhaFoto): { texto: string; corrigido: boolean } {
    const k = chaveDoNome(l.nome);
    const local = nomesAgora[k];
    if (local !== undefined) return local ? { texto: local, corrigido: true } : { texto: nomeDeExibicao(l.nome), corrigido: false };
    const salvo = dados?.nomes?.[k];
    return salvo ? { texto: salvo.nome, corrigido: true } : { texto: nomeDeExibicao(l.nome), corrigido: false };
  }

  /** Marca que o cliente lê hoje: a preenchida no painel, senão o laboratório do sistema (ou a que o nome cita). */
  function marcaAtual(l: LinhaFoto): { texto: string; preenchida: boolean } {
    const k = chaveDoNome(l.nome);
    const local = marcasAgora[k];
    if (local !== undefined) return local ? { texto: local, preenchida: true } : { texto: l.lab, preenchida: false };
    const salva = dados?.marcasOverride?.[k];
    return salva ? { texto: salva.marca, preenchida: true } : { texto: l.lab, preenchida: false };
  }

  /** Palavras de busca do produto (nomes populares e marcas): só a busca usa, o cliente não as lê. */
  function palavrasAtual(l: LinhaFoto): { texto: string; fonte: string } {
    const k = chaveDoNome(l.nome);
    if (palavrasAgora[k] !== undefined) return { texto: palavrasAgora[k], fonte: "equipe" };
    const salva = palavrasMapa[k];
    return { texto: salva?.palavras ?? "", fonte: salva?.fonte ?? "" };
  }

  async function salvarPalavras(l: LinhaFoto, texto: string) {
    const novo = texto.replace(/\s+/g, " ").trim();
    if (novo === palavrasAtual(l).texto.trim()) return;
    try {
      const r = await fetch("/api/interno/produto/palavras", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ original: l.nome, palavras: novo || null, por: por.trim() }) });
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        setAviso("Sua sessão venceu. Recarregue a página (F5), entre de novo e tente outra vez.");
        return;
      }
      const j = (await r.json().catch(() => null)) as { ok?: boolean; palavras?: string } | null;
      if (!r.ok || !j?.ok) {
        setAviso("Não consegui salvar as palavras de busca. Tente de novo.");
        return;
      }
      setPalavrasAgora((m) => ({ ...m, [chaveDoNome(l.nome)]: j.palavras ?? "" }));
      setAviso("Palavras de busca salvas. Valem na próxima publicação (em alguns minutos).");
    } catch {
      setAviso("Sem conexão. Tente de novo.");
    }
  }

  async function salvarMarca(l: LinhaFoto, texto: string) {
    const nova = texto.replace(/\s+/g, " ").trim();
    if (nova === marcaAtual(l).texto.trim() || (!nova && !marcaAtual(l).preenchida)) return;
    try {
      const r = await fetch("/api/interno/produto/marca", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ original: l.nome, marca: nova || null, por: por.trim() }),
      });
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        setAviso("Sua sessão venceu. Recarregue a página (F5), entre de novo e tente outra vez.");
        return;
      }
      const j = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string } | null;
      if (!r.ok || !j?.ok) {
        setAviso(j?.erro === "marca_invalida" ? "Marca inválida: use de 2 a 60 letras, sem < nem >." : "Não consegui salvar a marca. Tente de novo.");
        return;
      }
      setMarcasAgora((m) => ({ ...m, [chaveDoNome(l.nome)]: nova || null }));
      setAviso(nova ? "Marca salva no histórico. Vale na próxima publicação (em alguns minutos)." : "Voltou à marca automática. Vale na próxima publicação (em alguns minutos).");
    } catch {
      setAviso("Sem conexão. Tente de novo.");
    }
  }

  async function salvarNome(l: LinhaFoto, voltar = false, texto?: string) {
    try {
      const r = await fetch(voltar ? "/api/interno/produto/nome/desfazer" : "/api/interno/produto/nome", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ original: l.nome, nome: texto ?? textoNome, por: por.trim() }),
      });
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        setAviso("Sua sessão venceu. Recarregue a página (F5), entre de novo e tente outra vez.");
        return;
      }
      const j = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string } | null;
      if (!r.ok || !j?.ok) {
        return;
        return;
      }
      setNomesAgora((n) => ({ ...n, [chaveDoNome(l.nome)]: voltar ? null : textoNome.replace(/\s+/g, " ").trim() }));
      setEditandoNome(null);
      setAviso(voltar ? "Voltou ao nome automático. Vale na próxima publicação (em alguns minutos)." : "Nome salvo no histórico. Vale na próxima publicação (em alguns minutos).");
    } catch {
      setAviso("Sem conexão. Tente de novo.");
    }
  }


  function categoriaEfetiva(l: LinhaPainel): string {
    const k = chaveDoNome(l.nome);
    if (categoriasAgora[k]) return categoriasAgora[k];
    const salvo = dados?.categoriasOverride?.[k];
    return salvo?.categoria ?? l.categoria;
  }

  function estadoCategoria(l: LinhaPainel): string {
    const k = chaveDoNome(l.nome);
    if (Object.prototype.hasOwnProperty.call(categoriasAgora, k)) return categoriasAgora[k] === "" ? "auto" : categoriasAgora[k];
    return dados?.categoriasOverride?.[k]?.categoria ? dados.categoriasOverride[k].categoria : "auto";
  }

  function estadoControlado(l: LinhaPainel): "auto" | "sim" | "nao" {
    const k = chaveDoNome(l.nome);
    if (controladosAgora[k]) return controladosAgora[k];
    const salvo = dados?.controlados?.[k];
    return salvo?.estado ?? "auto";
  }

  /** Tira o produto do site (ele continua no PC). A equipe já está logada; a API registra quem e quando. */
  async function excluirProduto(l: LinhaPainel) {
    try {
      const r = await fetch("/api/interno/produto/excluir", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ nome: l.nome, por: por.trim() }),
      });
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        setAviso("Sua sessão venceu. Recarregue a página (F5), entre de novo e tente outra vez.");
        return;
      }
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.ok) { setAviso("Não consegui excluir. Tente de novo."); return; }
      setExcluindo(null);
      setProdutoConfig(null);
      setAviso(j.publicando ? "Produto excluído. Sai do site em poucos minutos." : "Produto excluído. Sai do site na próxima atualização.");
      await carregar();
    } catch { setAviso("Não consegui excluir. Tente de novo."); }
  }

  async function salvarControlado(l: LinhaPainel, estado: "auto" | "sim" | "nao") {
    try {
      const r = await fetch("/api/interno/produto/controlado", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ original: l.nome, estado, por: por.trim() }),
      });
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        setAviso("Sua sessão venceu. Recarregue a página (F5), entre de novo e tente outra vez.");
        return;
      }
      const j = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string } | null;
      if (!r.ok || !j?.ok) {
        return;
      }
      setControladosAgora((n) => ({ ...n, [chaveDoNome(l.nome)]: estado }));
      const rotulo = estado === "auto" ? "automático" : estado === "sim" ? "controlado" : "não controlado";
      setAviso(`Enquadramento (${rotulo}) salvo. Vale na próxima publicação (em alguns minutos).`);
    } catch {
      setAviso("Não consegui salvar o enquadramento controlado. Tente de novo.");
    }
  }

  function contextoPendencia(l: LinhaFoto) {
    return { marca: marcaAtual(l).texto, nomeCorrigido: nomeAtual(l).corrigido, temDescricao: comDescricao.has(l.ean) };
  }

  /** Quantos itens do filtro atual (sem a própria pendência) caem em cada pendência: o número que aparece na lista. */
  const contagemCategoria = useMemo(() => {
    const m: Record<string, number> = {};
    for (const l of linhas) m[l.categoria] = (m[l.categoria] ?? 0) + 1;
    return m;
  }, [linhas]);
  const contagemSubcategoria = useMemo(() => {
    const m: Record<string, number> = {};
    if (!categoria) return m;
    for (const l of linhas) if (l.categoria === categoria) { const sc = subcategoriaDe(l.nome, categoria); m[sc] = (m[sc] ?? 0) + 1; }
    return m;
  }, [linhas, categoria]);
  const contagemPendencias = useMemo(() => {
    const base = filtrarLinhas(linhas, { busca, categoria, estoque, fotos: busca.trim() ? "" : fotos, tipo, marcados });
    const total: Record<string, number> = {};
    for (const p of Object.keys(ROTULOS_PENDENCIA) as Exclude<Pendencia, "">[]) total[p] = base.filter((l) => temPendencia(l, p, contextoPendencia(l))).length;
    return total;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- contextoPendencia lê dados, marcasAgora e nomesAgora, listados abaixo
  }, [linhas, busca, categoria, estoque, fotos, tipo, marcados, dados, marcasAgora, nomesAgora, comDescricao]);

  const mudancas = dados?.mudancas ?? [];
  const contagemMudancas = useMemo(() => {
    const c: Record<string, number> = { novo: 0, esgotou: 0, voltou: 0, preco: 0 };
    for (const m of mudancas) c[m.t] = (c[m.t] ?? 0) + 1;
    return c;
  }, [mudancas]);
  const mudancasVisiveis = mudancas.filter((m) => !filtroMudanca || m.t === filtroMudanca).slice(0, 60);

  /** Descrição que o cliente lê hoje: a escrita no painel, senão a de pesquisa ou de IA (com a origem, para a equipe saber o que está editando). */
  function descricaoAtual(l: LinhaFoto): { texto: string; fonte: string; origem: string } {
    const k = chaveDoNome(l.nome);
    const local = descricoesAgora[k];
    if (local !== undefined) return local ? { ...local, origem: "painel" } : descricaoAutomatica(l);
    const salva = dados?.descricoesOverride?.[k];
    return salva ? { texto: salva.texto, fonte: salva.fonte ?? "", origem: "painel" } : descricaoAutomatica(l);
  }

  /** Pede ao Gemini uma sugestão e preenche os campos do popup. Nada é salvo: a equipe revisa e aperta Confirmar. */
  async function sugerirComIA(l: LinhaFoto, popup: Element | null) {
    setSugestaoIA({ ean: l.ean, carregando: true, msg: "" });
    try {
      const r = await fetch("/api/interno/ia/sugerir", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ original: l.nome, marca: marcaAtual(l).texto, categoria: categoriaEfetiva(l) }),
      });
      const corpo = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string; motivo?: string; resposta?: string; fontes?: string[]; sugestao?: { nome?: string; marca?: string; categoria?: string; descricao?: string } } | null;
      if (!r.ok || !corpo?.ok || !corpo.sugestao) {
        setSugestaoIA({ ean: l.ean, carregando: false, msg: corpo?.erro === "sem_ia" ? "A IA ainda não está ligada (falta a chave do Gemini)." : corpo?.erro === "limite" ? "Muitos pedidos seguidos. Espere um minuto." : `A IA não tem sugestão segura para este produto.${corpo?.motivo ? ` (Motivo técnico: ${corpo.motivo}${corpo.resposta ? ` — ${corpo.resposta}` : ""})` : ""}` });
        return;
      }
      const sg = corpo.sugestao;
      const pr = (campo: string) => popup?.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${campo}"]`) ?? null;
      const partes: string[] = [];
      const nomeEl = pr("pf-nome");
      if (sg.nome && nomeEl) { nomeEl.value = sg.nome; partes.push("nome"); }
      const marcaEl = pr("pf-marca");
      if (sg.marca && marcaEl && !marcaEl.value.trim()) { marcaEl.value = sg.marca; partes.push("marca"); }
      const descEl = pr("pf-descricao");
      if (sg.descricao && descEl) { descEl.value = sg.descricao; partes.push("descrição"); }
      const categoriaDiferente = sg.categoria && sg.categoria !== categoriaEfetiva(l) ? sg.categoria : undefined;
      setSugestaoIA({ ean: l.ean, carregando: false, msg: partes.length || categoriaDiferente ? `Sugestão da IA${partes.length ? ` preencheu: ${partes.join(", ")}` : ""}${corpo.fontes?.length ? ` (sites consultados: ${corpo.fontes.join(", ")})` : ""}. Revise e aperte Confirmar para salvar.` : "A IA não achou o que mudar neste produto.", categoria: categoriaDiferente });
    } catch {
      setSugestaoIA({ ean: l.ean, carregando: false, msg: "Não consegui falar com a IA agora." });
    }
  }

  function descricaoAutomatica(l: LinhaFoto): { texto: string; fonte: string; origem: string } {
    const d = dados?.descricoes?.[l.ean];
    return d ? { texto: d.t, fonte: d.f ?? "", origem: d.o } : { texto: "", fonte: "", origem: "" };
  }

  async function salvarDescricao(l: LinhaFoto, texto: string, fonte: string) {
    const novo = texto
      .replace(/\r\n?/g, "\n")
      .split(/\n\s*\n/)
      .map((paragrafo) => paragrafo.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join("\n\n");
    const atual = descricaoAtual(l);
    if (novo === atual.texto.trim() && fonte.trim() === atual.fonte.trim()) return;
    if (!novo && atual.origem !== "painel") return;
    try {
      const r = await fetch("/api/interno/produto/descricao", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ original: l.nome, texto: novo || null, fonte: fonte.trim() || null, por: por.trim() }),
      });
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        setAviso("Sua sessão venceu. Recarregue a página (F5), entre de novo e tente outra vez.");
        return;
      }
      const j = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string } | null;
      if (!r.ok || !j?.ok) {
        const msg: Record<string, string> = {
          promessa: "O texto tem promessa de efeito ou de resultado (cura, trata, alivia, \"48 horas\", \"clinicamente comprovado\", preço, ! ou ?). Reescreva só com fatos do produto.",
          tamanho: "A descrição precisa ter de 20 a 600 caracteres.",
          caracteres: "Não use < nem > na descrição.",
          fonte: "A fonte precisa ser um link que começa com https://.",
          restrito: "Medicamento, NBCAL e fórmula infantil não têm descrição escrita à mão: dependem do responsável técnico.",
        };
        setAviso(msg[j?.erro ?? ""] ?? "Não consegui salvar a descrição. Tente de novo.");
        return;
      }
      setDescricoesAgora((m) => ({ ...m, [chaveDoNome(l.nome)]: novo ? { texto: novo, fonte: fonte.trim() } : null }));
      setAviso(novo ? "Descrição salva no histórico. Vale na próxima publicação (em alguns minutos)." : "Voltou à descrição automática. Vale na próxima publicação (em alguns minutos).");
    } catch {
      setAviso("Sem conexão. Tente de novo.");
    }
  }

  function alternarSelecao(ean: string) {
    setSelecionados((antes) => {
      const novo = new Set(antes);
      if (novo.has(ean)) novo.delete(ean);
      else novo.add(ean);
      return novo;
    });
  }

  function sairDaSelecao() {
    setSelecionando(false);
    setSelecionados(new Set());
    setDestinoLote("");
  }

  /** Move todos os selecionados para a categoria escolhida, numa chamada só (uma publicação no fim). */
  async function moverSelecionados() {
    if (!destinoLote || selecionados.size === 0 || movendoLote) return;
    const escolhidos = linhas.filter((l) => selecionados.has(l.ean));
    setMovendoLote(true);
    try {
      const r = await fetch("/api/interno/produto/categoria/lote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ originais: escolhidos.map((l) => l.nome), categoria: destinoLote, por: por.trim() }),
      });
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        setAviso("Sua sessão venceu. Recarregue a página (F5), entre de novo e tente outra vez.");
        return;
      }
      const j = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string; aplicados?: string[]; bloqueados?: string[] } | null;
      if (!r.ok || !j?.ok) {
        setAviso(j?.erro === "pedido_invalido" ? "Selecione de 1 a 300 produtos." : "Não consegui mover os produtos. Tente de novo.");
        return;
      }
      const feitos = new Set((j.aplicados ?? []).map((n) => chaveDoNome(n)));
      setCategoriasAgora((n) => {
        const novo = { ...n };
        for (const k of feitos) novo[k] = destinoLote === "auto" ? "" : destinoLote;
        return novo;
      });
      if (destinoLote !== "auto" && destinoLote !== "Medicamentos") {
        setControladosAgora((n) => {
          const novo = { ...n };
          for (const k of feitos) novo[k] = "auto";
          return novo;
        });
      }
      const bloqueados = j.bloqueados ?? [];
      const destino = destinoLote === "auto" ? "a categoria automática" : destinoLote;
      setAviso(`${feitos.size} ${feitos.size === 1 ? "produto movido" : "produtos movidos"} para ${destino}. Vale na próxima publicação (em alguns minutos).${bloqueados.length ? ` ${bloqueados.length} ficaram de fora por serem receita ou controlado do sistema (não saem de Medicamentos).` : ""}`);
      sairDaSelecao();
    } catch {
      setAviso("Sem conexão. Tente de novo.");
    } finally {
      setMovendoLote(false);
    }
  }

  async function salvarCategoria(l: LinhaPainel, categoria: string) {
    if (categoria !== "auto" && categoria !== "Medicamentos" && l.sistemaRestrito) {
      setAviso("Este item é receita ou controlado no sistema. Não pode sair de Medicamentos.");
      return;
    }
    const kOtim = chaveDoNome(l.nome);
    const anterior = categoriasAgora[kOtim];
    setCategoriasAgora((n) => ({ ...n, [kOtim]: categoria === "auto" ? "" : categoria }));
    const voltar = () => setCategoriasAgora((n) => ({ ...n, [kOtim]: anterior ?? "" }));
    try {
      const r = await fetch("/api/interno/produto/categoria", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ original: l.nome, categoria, por: por.trim() }),
      });
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        voltar();
        setAviso("Sua sessão venceu. Recarregue a página (F5), entre de novo e tente outra vez.");
        return;
      }
      const j = (await r.json().catch(() => null)) as { ok?: boolean; erro?: string } | null;
      if (!r.ok || !j?.ok) {
        const msg: Record<string, string> = {
          sistema_restrito: "Este item é receita ou controlado no sistema. Não pode sair de Medicamentos.",
          categoria_invalida: "Categoria inválida.",
        };
        voltar();
        setAviso(msg[j?.erro ?? ""] ?? "Não consegui salvar a categoria. Tente de novo.");
        return;
      }
      const k = chaveDoNome(l.nome);
      setCategoriasAgora((n) => ({ ...n, [k]: categoria === "auto" ? "" : categoria }));
      if (categoria !== "auto" && categoria !== "Medicamentos") {
        setControladosAgora((n) => ({ ...n, [k]: "auto" }));
      }
      setAviso(categoria === "auto" ? "Categoria automática. Vale na próxima publicação (em alguns minutos)." : `Categoria “${categoria}” salva. Vale na próxima publicação (em alguns minutos).`);
    } catch {
      setAviso("Não consegui salvar a categoria. Tente de novo.");
    }
  }

  async function copiarCodigo(ean: string) {
    try {
      await navigator.clipboard.writeText(ean);
    } catch {
      // Sem permissão da área de transferência: seleciona num campo temporário e copia.
      const campo = document.createElement("textarea");
      campo.value = ean;
      campo.style.position = "fixed";
      campo.style.opacity = "0";
      document.body.appendChild(campo);
      campo.select();
      document.execCommand("copy");
      campo.remove();
    }
    setCopiado(ean);
    window.setTimeout(() => setCopiado((atual) => (atual === ean ? null : atual)), 1500);
  }

  const mudar = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPagina(1);
  };

  if (!montado) {
    return (
      <section className="painel-fotos">
        <header className="pf-cabeca">
          {titulo ? (nivel === 2 ? <h2>{titulo}</h2> : <h1>{titulo}</h1>) : null}
          {descricao ? <p>{descricao}</p> : null}
        </header>
        <p>Carregando painel de produtos…</p>
      </section>
    );
  }

  return (
    <>
    <section className="painel-fotos">
      <header className="pf-cabeca">
        {titulo ? (nivel === 2 ? <h2>{titulo}</h2> : <h1>{titulo}</h1>) : null}
        {descricao ? <p>{descricao}</p> : null}
      </header>
      {atualizando ? <div className="pf-barra-atualiza" role="progressbar" aria-label="Atualizando os produtos" /> : null}
      {dados?.geradoEm && modo !== "fotos" ? (() => {
        const d = new Date(dados.geradoEm);
        if (Number.isNaN(d.getTime())) return null;
        const quando = d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
        return <p className="pf-atualizado">Estoque de {quando}{atualizando ? " · atualizando…" : ""}</p>;
      })() : null}
      {mostraGestao ? <PainelCatalogo /> : null}
      {erro ? <p role="alert">Não consegui ler o estoque agora. O PC da loja ou o acesso aos dados pode estar parado. <button type="button" onClick={() => void carregar()}>Tentar de novo</button></p> : null}
      {!dados && !erro ? (
        <div className="pf-esqueleto" aria-busy="true" aria-label="Carregando produtos">
          {Array.from({ length: 8 }).map((_, i) => <div key={i} className="pf-esqueleto-card" />)}
        </div>
      ) : null}
      {dados ? (
        <>
          
          
          

          {mostraFotos && dados.publicacaoRapida === false ? (
            <p className="pf-aviso" role="note">Publicação rápida desligada. O arquivo fixo sai na próxima sincronização do GitHub.</p>
          ) : null}
          {arrastando ? <p className="pf-solte" role="status">Solte aqui para enviar a foto de &ldquo;{linhas.find((x) => x.ean === arrastando)?.nome}&rdquo;</p> : null}

                    <div className="pf-barra" role="search">
            <label className="pf-busca">
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="m20 20-4.4-4.4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
              <input type="search" value={busca} onChange={(e) => mudar(setBusca)(e.target.value)} placeholder="Buscar produto, laboratório ou código" aria-label="Buscar" />
            </label>
            <FiltroCategorias
              categorias={dados.categorias}
              categoria={categoria}
              onCategoria={(c) => { mudar(setCategoria)(c); setSubcategoria(""); }}
              subcategorias={categoria ? subcategoriasDe(categoria) : []}
              subcategoria={subcategoria}
              onSubcategoria={(s) => { setSubcategoria(s); setPagina(1); }}
              contagemCategoria={contagemCategoria}
              contagemSubcategoria={contagemSubcategoria}
              total={linhas.length}
            />
            {mostraFotos ? (
            <select className="pf-select" value={fotos} onChange={(e) => mudar(setFotos)(e.target.value as FiltroFotos["fotos"])} aria-label="Fotos">
              <option value="faltam">Faltam foto</option>
              <option value="site">Já estão no site</option>
              <option value="">Todos</option>
            </select>
            ) : null}
          </div>
          {mostraGestao ? <div className="pf-selecao-controle">
            <button type="button" className={`pf-botao${selecionando ? " pf-botao--primario" : ""}`} aria-pressed={selecionando} onClick={() => (selecionando ? sairDaSelecao() : setSelecionando(true))}>
              {selecionando ? "Sair da seleção" : "Selecionar vários"}
            </button>
            {selecionando ? (
              <>
                <button type="button" className="pf-botao" onClick={() => setSelecionados(new Set(filtradas.slice(0, 300).map((l) => l.ean)))}>
                  Selecionar os {Math.min(filtradas.length, 300)} do filtro
                </button>
                {filtradas.length > 300 ? <span className="pf-selecao-nota">Máximo de 300 por vez: refine o filtro.</span> : null}
              </>
            ) : null}
          </div> : null}
          <div className="pf-grade pf-grade--pagina" key={`pagina-${paginaAtual}`}>
            {visiveisAgora.map((l) => {
              const faixa = l.estoque <= 0 ? "zero" : l.estoque <= 5 ? "baixo" : "normal";
              const urlFoto = pendentes.has(l.ean) || envios[l.ean] === "enviada" ? `/api/foto-nova?ean=${l.ean}&v=${envios[l.ean] === "enviada" ? "n" : "p"}` : `/produtos/${l.ean}.webp`;
              return (
                <article key={l.ean} data-ean={l.ean} tabIndex={0} onFocus={() => setAlvoColar(l.ean)} className={`pf-card${faixa === "zero" ? " pf-card--zero" : ""}${piscaEan === l.ean ? " pf-card--salvo" : ""}`} onAnimationEnd={() => { if (piscaEan === l.ean) setPiscaEan(null); }}>
                  <div className="pf-card-topo">
                    {selecionando ? (
                      <label className="pf-selecao-caixa">
                        <input type="checkbox" checked={selecionados.has(l.ean)} onChange={() => alternarSelecao(l.ean)} aria-label={`Selecionar ${nomeAtual(l).texto}`} />
                      </label>
                    ) : null}
                    <span className={`pf-qtd pf-qtd-${faixa}`} title={faixa === "zero" ? "Sem estoque" : faixa === "baixo" ? "Estoque baixo" : "Estoque normal"}>{l.estoque} {l.estoque === 1 ? "unidade" : "unidades"}</span>
                    {estadoControlado(l) === "sim" ? <span className="pf-chip pf-chip-ctl">Controlado</span> : null}
                    <button type="button" className="pf-engrenagem" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setOrigemConfig({ bx: r.left + r.width / 2, by: r.top + r.height / 2 }); setProdutoConfig(l.ean); }} aria-label={`Configurar ${nomeAtual(l).texto}`}>
                      <IconeAlternar aberto={produtoConfig === l.ean} size={20} />
                    </button>
                  </div>
                  <div className="pf-card-foto">
                    {l.noSite ? (
                      <img src={urlFoto} alt="" width="176" height="176" loading="lazy" decoding="async" />
                    ) : !mostraFotos ? (
                      <div className="pf-foto-vazia">Sem foto</div>
                    ) : (
                      <FileDrop
                        estado={envios[l.ean] === "enviando" ? "enviando" : envios[l.ean] === "enviada" ? "pronto" : "parado"}
                        rotulo={`Enviar foto de ${nomeAtual(l).texto}`}
                        onArquivo={(arquivo) => void enviarFoto(l, arquivo)}
                      />
                    )}
                  </div>
                  <h3 className="pf-card-nome" title={nomeAtual(l).texto}>{nomeAtual(l).texto}</h3>
                  <p className={marcaAtual(l).texto ? "pf-card-lab" : "pf-card-lab pf-card-lab-vazio"}>{marcaAtual(l).texto || "Sem marca informada"}</p>
                  <dl className="pf-card-dados">
                    <div><dt>Categoria</dt><dd>{categoriaEfetiva(l)}</dd></div>
                    <div><dt>Código</dt><dd className="pf-mono" title={l.ean}>{l.semCodigo ? "sem código" : l.ean}</dd>
                      {l.semCodigo ? null : <button type="button" className="pf-copiar" aria-label={`Copiar código ${l.ean}`} onClick={() => void copiarCodigo(l.ean)}>{copiado === l.ean ? "Copiado ✓" : "Copiar"}</button>}
                      {copiado === l.ean ? <span className="pf-copiar-aviso" role="status">Código {l.ean} copiado</span> : null}
                    </div>
                    <div><dt>Preço</dt><dd className="pf-preco">{REAIS.format(l.preco)}</dd></div>
                  </dl>
                </article>
              );
            })}
          </div>
          {totalPaginas > 1 ? (
            <p className="pf-paginas">
              <button type="button" className="pf-pagina-anterior" disabled={paginaAtual <= 1} onClick={() => irPagina(paginaAtual - 1)}>Anterior</button>
              <span>Página {paginaAtual} de {totalPaginas}</span>
              <button type="button" className="pf-pagina-proxima" disabled={paginaAtual >= totalPaginas} onClick={() => irPagina(paginaAtual + 1)}>Próxima</button>
            </p>
          ) : null}
        </>
      ) : null}
    </section>
      {selecionando && selecionados.size > 0 ? (
        <div className="pf-selecao-barra" role="region" aria-label="Mover os produtos selecionados">
          <strong>{selecionados.size} {selecionados.size === 1 ? "selecionado" : "selecionados"}</strong>
          <select className="pf-select" value={destinoLote} onChange={(e) => setDestinoLote(e.target.value)} aria-label="Mover para a categoria">
            <option value="">Mover para…</option>
            <option value="auto">Automática (a do sistema)</option>
            {CATEGORIAS_VALIDAS.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <button type="button" className="pf-botao pf-botao--primario" disabled={!destinoLote || movendoLote} onClick={() => void moverSelecionados()}>
            {movendoLote ? "Movendo…" : "Mover"}
          </button>
          <button type="button" className="pf-botao" onClick={() => setSelecionados(new Set())}>Limpar</button>
        </div>
      ) : null}
      {produtoConfig && typeof document !== "undefined" ? createPortal((() => {
        const l = linhas.find((x) => x.ean === produtoConfig);
        if (!l) return null;
        const urlFoto = pendentes.has(l.ean) || envios[l.ean] === "enviada" ? `/api/foto-nova?ean=${l.ean}&v=${envios[l.ean] === "enviada" ? "n" : "p"}` : `/produtos/${l.ean}.webp`;
        return (
          <div className="pf-modal-fundo" onClick={(e) => { if (e.target === e.currentTarget) setProdutoConfig(null); }}>
            <div className="pf-modal" ref={(el) => { if (el && origemConfig) { const cx = el.offsetLeft + el.offsetWidth / 2; const cy = el.offsetTop + el.offsetHeight / 2; el.style.setProperty("--ox", `${origemConfig.bx - cx}px`); el.style.setProperty("--oy", `${origemConfig.by - cy}px`); el.style.transformOrigin = `${((origemConfig.bx - el.offsetLeft) / el.offsetWidth) * 100}% ${((origemConfig.by - el.offsetTop) / el.offsetHeight) * 100}%`; } }} role="dialog" aria-modal="true" aria-label={`Configurar ${nomeAtual(l).texto}`}>
              <div className="pf-modal-topo">
                <div>
                  <h2 className="pf-modal-titulo" title={nomeAtual(l).texto}>{nomeAtual(l).texto}</h2>
                  <p className="pf-mono">{l.semCodigo ? "sem código de barras" : l.ean} · {REAIS.format(l.preco)} · {l.estoque} {l.estoque === 1 ? "unidade" : "unidades"}</p>
                </div>
                <button type="button" className="pf-modal-fechar" onClick={() => setProdutoConfig(null)} aria-label="Fechar">×</button>
              </div>
              <div className="pf-modal-corpo">
                {mostraFotos ? <section className="pf-campo">
                  <span className="pf-campo-rotulo">Foto</span>
                  <div className="pf-foto-linha">
                    {l.noSite ? <img src={urlFoto} alt="" width="80" height="80" loading="lazy" decoding="async" /> : <div className="pf-foto-vazia">Sem foto</div>}
                    {l.noSite ? <button type="button" className="pf-foto-remover" aria-label="Tirar a foto" title="Tirar a foto" onClick={() => void removerFoto(l)}>×</button> : null}
                  </div>
                </section> : null}
                {mostraFotos ? <FotosExtras ean={l.ean} nome={nomeAtual(l).texto} /> : null}
                {mostraGestao ? <>
                <div className="pf-campo">
                  <button type="button" className="pf-botao" disabled={sugestaoIA?.carregando === true} onClick={(e) => void sugerirComIA(l, e.currentTarget.closest('[role="dialog"]'))}>
                    {sugestaoIA?.ean === l.ean && sugestaoIA.carregando ? "Pensando…" : "Sugerir com IA"}
                  </button>
                  {sugestaoIA?.ean === l.ean && sugestaoIA.msg ? <small className="pf-dica" role="status">{sugestaoIA.msg}</small> : null}
                  {sugestaoIA?.ean === l.ean && sugestaoIA.categoria ? (
                    <small className="pf-dica">
                      A IA sugere a categoria <b>{sugestaoIA.categoria}</b>.{" "}
                      <button type="button" className="pf-botao" onClick={() => { void salvarCategoria(l, sugestaoIA.categoria as string); setSugestaoIA({ ...sugestaoIA, categoria: undefined }); }}>Aplicar</button>
                    </small>
                  ) : null}
                </div>
                <label className="pf-campo">
                  <span className="pf-campo-rotulo">Nome</span>
                  <input className="pf-entrada" name="pf-nome" type="text" defaultValue={nomeAtual(l).texto} onBlur={(e) => void salvarNome(l, false, e.target.value)} />
                </label>
                {categoriaEfetiva(l) !== "Medicamentos" && !l.sistemaRestrito ? (
                  <div className="pf-campo">
                    <label className="pf-campo-rotulo" htmlFor="pf-descricao">Descrição para o cliente</label>
                    <textarea id="pf-descricao" className="pf-entrada pf-area" name="pf-descricao" rows={4} maxLength={600} placeholder="Ainda não temos descrição. Escreva só fatos do produto (tipo, tamanho, ingredientes do rótulo, modo de uso)." defaultValue={descricaoAtual(l).texto} />
                    <input className="pf-entrada" name="pf-fonte" type="url" placeholder="Link da fonte, se houver (https://...)" defaultValue={descricaoAtual(l).fonte} />
                    <small className="pf-dica">{({ painel: "Escrita pela equipe.", pesquisa: "Veio de pesquisa em página oficial: ao editar, vira da equipe.", ia: "Texto automático (IA): ao editar, vira da equipe.", modelo: "Texto padrão automático: ao editar, vira da equipe." } as Record<string, string>)[descricaoAtual(l).origem] ?? "Sem texto ainda."} Sem promessa de efeito.</small>
                  </div>
                ) : null}
                <label className="pf-campo">
                  <span className="pf-campo-rotulo">Marca ou laboratório</span>
                  <input className="pf-entrada" name="pf-marca" type="text" maxLength={60} placeholder="Sem marca informada" defaultValue={marcaAtual(l).texto} />
                </label>
                {/* Todos os produtos, remédio incluído: só a busca usa estas palavras e o cliente nunca as lê. */}
                {(
                  <label className="pf-campo">
                    <span className="pf-campo-rotulo">Palavras de busca</span>
                    <input className="pf-entrada" name="pf-palavras" type="text" maxLength={200} placeholder="Ex.: aparelho de barbear, lamina (separe por vírgula)" defaultValue={palavrasAtual(l).texto} />
                  </label>
                )}
                <label className="pf-campo">
                  <span className="pf-campo-rotulo">Categoria</span>
                  <select className="pf-entrada" name="pf-categoria" value={estadoCategoria(l)} onChange={(e) => void salvarCategoria(l, e.target.value)}>
                    <option value="auto">Automático</option>
                    {CATEGORIAS_VALIDAS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </label>
                {categoriaEfetiva(l) === "Medicamentos" ? (
                  <div className="pf-campo pf-campo--linha">
                    <span className="pf-campo-rotulo" id="pf-rotulo-ctl">Controlado</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={estadoControlado(l) === "sim"}
                      aria-labelledby="pf-rotulo-ctl"
                      className="pf-chave"
                      onClick={() => {
                        const novo = estadoControlado(l) === "sim" ? "nao" : "sim";
                        setControladosAgora((c) => ({ ...c, [chaveDoNome(l.nome)]: novo }));
                        void salvarControlado(l, novo);
                      }}
                    />
                  </div>
                ) : null}
                {/* Variações (tamanho, cor...): liga este produto aos outros tamanhos ou cores. Fora de medicamento, e só com código de barras. */}
                {categoriaEfetiva(l) !== "Medicamentos" && !l.semCodigo && /^\d{8,14}$/.test(l.ean) ? <VariacoesPainel ean={l.ean} nome={nomeAtual(l).texto} /> : null}
                </> : null}
              </div>
              {mostraGestao ? <>
              {excluindo === l.ean ? (
                <div role="alertdialog" aria-label="Confirmar exclusão" className="pf-perigo">
                  <p>Excluir <b>{nomeAtual(l).texto}</b> do site? Ele continua no sistema da loja e só deixa de aparecer para o cliente.</p>
                  <div className="pf-modal-acoes">
                    <button type="button" className="pf-botao pf-botao--perigo" onClick={() => void excluirProduto(l)}>Sim, excluir</button>
                    <button type="button" className="pf-botao" onClick={() => setExcluindo(null)}>Não</button>
                  </div>
                </div>
              ) : (
                <button type="button" className="pf-botao pf-botao--contorno-perigo" onClick={() => setExcluindo(l.ean)}>Excluir produto</button>
              )}
              <div className="pf-modal-acoes pf-modal-rodape">
                <button type="button" className="pf-botao" onClick={() => setProdutoConfig(null)}>Cancelar</button>
                <button
                  type="button"
                  className="pf-botao pf-botao--primario pf-botao--cheio"
                  disabled={salvoAgora}
                  onClick={async (e) => {
                    // Só os campos deste popup (a página tem outros campos de texto e listas).
                    const popup = e.currentTarget.closest('[role="dialog"]');
                    setSalvoAgora(true);
                    const nomeInput = popup?.querySelector<HTMLInputElement>('input[name="pf-nome"]');
                    const catSelect = popup?.querySelector<HTMLSelectElement>('select[name="pf-categoria"]');
                    const marcaInput = popup?.querySelector<HTMLInputElement>('input[name="pf-marca"]');
                    if (marcaInput) await salvarMarca(l, marcaInput.value);
                    const palavrasInput = popup?.querySelector<HTMLInputElement>('input[name="pf-palavras"]');
                    if (palavrasInput) await salvarPalavras(l, palavrasInput.value);
                    const descInput = popup?.querySelector<HTMLTextAreaElement>('textarea[name="pf-descricao"]');
                    const fonteInput = popup?.querySelector<HTMLInputElement>('input[name="pf-fonte"]');
                    if (descInput) await salvarDescricao(l, descInput.value, fonteInput?.value ?? "");
                    if (nomeInput && nomeInput.value.trim() && nomeInput.value.trim() !== nomeAtual(l).texto) {
                      await salvarNome(l, false, nomeInput.value.trim());
                    }
                    if (catSelect && catSelect.value !== estadoCategoria(l)) await salvarCategoria(l, catSelect.value);
                    // Mostra "✓ Salvo" um instante, depois fecha e pisca a linha salva.
                    window.setTimeout(() => {
                      setSalvoAgora(false);
                      setProdutoConfig(null);
                      setPiscaEan(l.ean);
                      // Garante a limpeza da classe mesmo que o navegador não dispare o fim da animação.
                      window.setTimeout(() => setPiscaEan((atual) => (atual === l.ean ? null : atual)), 1200);
                    }, 900);
                  }}
                >
                  {salvoAgora ? "✓ Salvo" : "Confirmar"}
                </button>
              </div>
              </> : (
                <div className="pf-modal-acoes pf-modal-rodape">
                  <button type="button" className="pf-botao pf-botao--primario pf-botao--cheio" onClick={() => setProdutoConfig(null)}>Confirmar</button>
                </div>
              )}
            </div>
          </div>
        );
      })(), document.body) : null}
    </>
  );
}
