"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  agruparItensPrateleira,
  classificarSla,
  codigosBarrasIguais,
  escaparHtml,
  filtrarFilaExpedicao,
  gerarHtmlEtiquetaSacola,
  linkItemEmFalta,
  linkWhatsappCliente,
  opcoesEtiquetaDoPedido,
  ORDEM_SETORES_PRATELEIRA,
  proximaEtapaSeparacao,
} from "../expedicao";
import type { PreVendaOperacional } from "./PreVendasPainel";
import ModalNovoPedido from "./ModalNovoPedido";
import { telefoneLegivel, trocoCalculado, valorPagoDoPagamento } from "../cliente-pedido";
import {
  mensagemErroPonte,
  PONTE_DMASTER_URL_PADRAO,
  prepararItensParaPonte,
  type JanelaAbertaPonte,
  type ModoImpressaoPonte,
  type ModoQuantidadePonte,
  type RespostaLancamentoPonte,
  type StatusPonteDMaster,
} from "../ponte-dmaster";
import {
  bytesParaBase64,
  gerarEscPosEtiquetaSacola,
  gerarEscPosRomaneioMotoboy,
  gerarHtmlRomaneioMotoboy,
  resumirLoteMotoboy,
} from "../escpos-etiqueta";
import "./pre-vendas.css";
import "./pedido-separacao.css";

const SEM_DADO = "Não informado pelo cliente";
const dinheiro = (centavos: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(centavos / 100);
const UNIDADE: Record<string, string> = { fatima: "Nossa Senhora de Fátima", nacoes: "Nações Unidas", itacolomi: "Itacolomi" };
const dataHora = (texto: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(texto));
function tempoSlaLegivel(minutos: number): string {
  if (minutos < 60) return `${minutos} min`;
  if (minutos < 1440) {
    const h = Math.floor(minutos / 60);
    const m = minutos % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  const d = Math.floor(minutos / 1440);
  return `${d}d`;
}

const CHAVE_RESPONSAVEL = "uf_separacao_responsavel";
const CHAVE_SOM = "uf_separacao_som";
const CHAVE_IMPRESSAO_SILENCIOSA = "uf_separacao_print_silenciosa";
const CHAVE_AUTO_PRONTO = "uf_separacao_auto_pronto";
const CHAVE_AUTO_AVANCAR = "uf_separacao_auto_avancar";
const CHAVE_PONTE_TOKEN = "uf_ponte_dmaster_token";
const CHAVE_PONTE_LANCADOS = "uf_ponte_dmaster_lancados";
const ETAPAS_PRONTAS = new Set(["pronto", "em_entrega", "aguardando_retirada"]);

function decodificarPayloadWhatsapp(param: string): string | null {
  try {
    const base64 = param.replace(/-/g, "+").replace(/_/g, "/");
    const pad = base64.length % 4 === 0 ? "" : "=".repeat(4 - (base64.length % 4));
    const bin = atob(base64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const texto = new TextDecoder("utf-8").decode(bytes).trim();
    return texto.length >= 3 ? texto.slice(0, 2000) : null;
  } catch {
    return null;
  }
}

type AbaFila = "a_separar" | "aguardando_cliente" | "prontos" | "concluidos" | "cancelados";

let audioCtxCompartilhado: AudioContext | null = null;

function tocarAlertaSonoro(tipo: "novo" | "ok" | "erro") {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxCompartilhado || audioCtxCompartilhado.state === "closed") {
      audioCtxCompartilhado = new AudioCtx();
    }
    const ctx = audioCtxCompartilhado;
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    const agora = ctx.currentTime;
    const notas = tipo === "novo" ? [660, 880] : tipo === "ok" ? [880] : [260];
    notas.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const ganho = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, agora + i * 0.1);
      ganho.gain.setValueAtTime(0.08, agora + i * 0.1);
      ganho.gain.exponentialRampToValueAtTime(0.001, agora + i * 0.1 + 0.09);
      osc.connect(ganho);
      ganho.connect(ctx.destination);
      osc.start(agora + i * 0.1);
      osc.stop(agora + i * 0.1 + 0.1);
    });
  } catch { /* áudio indisponível */ }
}

function imprimirHtmlEtiqueta(html: string) {
  const popup = window.open("", "_blank", "width=420,height=680");
  if (popup) {
    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    window.setTimeout(() => popup.print(), 150);
    return;
  }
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

export default function PainelSeparacaoFila({ pedidoId, linkInvalido }: {
  pedidoId?: string | null;
  linkInvalido?: boolean;
} = {}) {
  const router = useRouter();
  const [pedidos, setPedidos] = useState<PreVendaOperacional[]>([]);
  const [busca, setBusca] = useState("");
  const [aba, setAba] = useState<AbaFila>("a_separar");
  const [selecionadoId, setSelecionadoId] = useState<string | null>(pedidoId ?? null);
  const [mobileDetalheAberto, setMobileDetalheAberto] = useState(Boolean(pedidoId));
  const [ajustesAberto, setAjustesAberto] = useState(false);
  const [novoPedidoAberto, setNovoPedidoAberto] = useState(false);
  const [pedidoEditando, setPedidoEditando] = useState<PreVendaOperacional | null>(null);
  const [textoInicialWhatsapp, setTextoInicialWhatsapp] = useState<string | null>(null);
  const [motoboyAberto, setMotoboyAberto] = useState(false);
  const [motoboySelecionados, setMotoboySelecionados] = useState<Record<string, boolean>>({});
  const [despachandoMotoboy, setDespachandoMotoboy] = useState(false);
  const [loteAberto, setLoteAberto] = useState(false);
  const [lotePegos, setLotePegos] = useState<Record<string, boolean>>({});
  const [dandoBaixaLote, setDandoBaixaLote] = useState(false);
  const [avisoLote, setAvisoLote] = useState("");
  const [fotoAmpliada, setFotoAmpliada] = useState<{ src: string; nome: string; ean?: string; quantidade?: number } | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [erroOperacao, setErroOperacao] = useState("");
  const [salvandoId, setSalvandoId] = useState<string | null>(null);
  const [concluindoId, setConcluindoId] = useState<string | null>(null);
  const [confirmandoCancelarId, setConfirmandoCancelarId] = useState<string | null>(null);
  const [confirmandoConcluirId, setConfirmandoConcluirId] = useState<string | null>(null);
  const [copiadoChave, setCopiadoChave] = useState<string | null>(null);
  const [responsavel, setResponsavel] = useState("Equipe");
  const [somAtivo, setSomAtivo] = useState(true);
  const [impressaoSilenciosa, setImpressaoSilenciosa] = useState(true);
  const [autoProntoAoBipar, setAutoProntoAoBipar] = useState(true);
  const [autoAvancar, setAutoAvancar] = useState(true);
  const [notifPermissao, setNotifPermissao] = useState<NotificationPermission | "indisponivel">("indisponivel");
  const [agoraMs, setAgoraMs] = useState(() => Date.now());
  const [scannerStatus, setScannerStatus] = useState<{ ok: boolean; texto: string } | null>(null);
  const [bipados, setBipados] = useState<Record<string, number>>({});
  const [ponteToken, setPonteToken] = useState("");
  const [ponteStatus, setPonteStatus] = useState<StatusPonteDMaster | null>(null);
  const [ponteTestando, setPonteTestando] = useState(false);
  const [ponteJanelas, setPonteJanelas] = useState<JanelaAbertaPonte[]>([]);
  const [ponteImpressoras, setPonteImpressoras] = useState<string[]>([]);
  const [ponteImpressora, setPonteImpressora] = useState("");
  const [ponteModoImpressao, setPonteModoImpressao] = useState<ModoImpressaoPonte>("escpos");
  const [ponteBloquearEntrada, setPonteBloquearEntrada] = useState(true);
  const [ponteFiltroJanela, setPonteFiltroJanela] = useState("DMaster");
  const [ponteModoQtd, setPonteModoQtd] = useState<ModoQuantidadePonte>("repetir");
  const [ponteAvisoConfig, setPonteAvisoConfig] = useState("");
  const [ponteSalvandoConfig, setPonteSalvandoConfig] = useState(false);
  const [ponteLancandoId, setPonteLancandoId] = useState<string | null>(null);
  const [ponteFeedback, setPonteFeedback] = useState<{ pedidoId: string; ok: boolean; texto: string } | null>(null);
  const [ponteLancados, setPonteLancados] = useState<Record<string, boolean>>({});
  const [confirmandoRelancarId, setConfirmandoRelancarId] = useState<string | null>(null);

  const idsConhecidosRef = useRef<Set<string> | null>(null);
  const buscaRef = useRef<HTMLInputElement>(null);
  const scannerRef = useRef<HTMLInputElement>(null);
  const tituloOriginalRef = useRef<string | null>(null);
  const pedidoRecemCriadoRef = useRef<string | null>(null);
  const pedidosRef = useRef<PreVendaOperacional[]>([]);
  const bipadosRef = useRef<Record<string, number>>({});
  const versaoLogisticaRef = useRef<Map<string, string | null>>(new Map());
  const filaSalvarRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const emSalvamentoRef = useRef<Map<string, number>>(new Map());
  const scannerBurstRef = useRef<{ ultimaTeclaMs: number; teclasRapidas: number; timer: number | null }>({
    ultimaTeclaMs: 0,
    teclasRapidas: 0,
    timer: null,
  });
  const globalScanRef = useRef<{ buffer: string; ultimaTeclaMs: number }>({ buffer: "", ultimaTeclaMs: 0 });

  const verificarPonte = useCallback(async (tokenInformado?: string, silencioso = false) => {
    const chave = (tokenInformado ?? ponteToken).trim();
    if (!silencioso) {
      setPonteTestando(true);
      setPonteAvisoConfig("");
    }
    try {
      const resp = await fetch(`${PONTE_DMASTER_URL_PADRAO}/status`, {
        headers: chave ? { "X-Ponte-Token": chave } : undefined,
      });
      const dados = await resp.json().catch(() => null) as StatusPonteDMaster | null;
      if (!resp.ok || !dados?.ok) throw new Error("offline");
      setPonteStatus(dados);
      if (dados.filtroJanela) setPonteFiltroJanela(dados.filtroJanela);
      if (dados.modoQuantidade) setPonteModoQtd(dados.modoQuantidade);
      if (typeof dados.impressora === "string") setPonteImpressora(dados.impressora);
      if (dados.modoImpressao === "escpos" || dados.modoImpressao === "html") setPonteModoImpressao(dados.modoImpressao);
      if (typeof dados.bloquearEntrada === "boolean") setPonteBloquearEntrada(dados.bloquearEntrada);
      if (dados.autenticado && chave) {
        const [respJanelas, respImp] = await Promise.all([
          fetch(`${PONTE_DMASTER_URL_PADRAO}/janelas`, { headers: { "X-Ponte-Token": chave } }).catch(() => null),
          fetch(`${PONTE_DMASTER_URL_PADRAO}/impressoras`, { headers: { "X-Ponte-Token": chave } }).catch(() => null),
        ]);
        const dadosJanelas = respJanelas ? await respJanelas.json().catch(() => null) as { ok?: boolean; janelas?: JanelaAbertaPonte[] } | null : null;
        if (dadosJanelas?.ok && Array.isArray(dadosJanelas.janelas)) {
          setPonteJanelas(dadosJanelas.janelas);
        }
        const dadosImp = respImp ? await respImp.json().catch(() => null) as { ok?: boolean; impressoras?: string[]; selecionada?: string } | null : null;
        if (dadosImp?.ok && Array.isArray(dadosImp.impressoras)) {
          setPonteImpressoras(dadosImp.impressoras);
          if (typeof dadosImp.selecionada === "string") setPonteImpressora(dadosImp.selecionada);
        }
        if (!silencioso) {
          setPonteAvisoConfig(
            dados.janelaEncontrada
              ? `Conectada! Janela encontrada: "${dados.tituloJanela ?? dados.filtroJanela}".`
              : `Conectada, mas a janela "${dados.filtroJanela ?? "DMaster"}" ainda não está aberta.`,
          );
        }
      } else if (!silencioso) {
        setPonteAvisoConfig("Ponte encontrada, mas a chave não confere. Copie a chave exibida na janela da Ponte DMaster.");
      }
    } catch {
      setPonteStatus(null);
      setPonteJanelas([]);
      if (!silencioso) {
        setPonteAvisoConfig("Ponte desligada neste PC. Abra Iniciar-Ponte-DMaster.bat e tente novamente.");
      }
    } finally {
      if (!silencioso) setPonteTestando(false);
    }
  }, [ponteToken]);

  const salvarConfigPonte = useCallback(async () => {
    const chave = ponteToken.trim();
    if (!chave) {
      setPonteAvisoConfig("Informe a chave da ponte antes de salvar.");
      return;
    }
    setPonteSalvandoConfig(true);
    setPonteAvisoConfig("");
    try {
      const resp = await fetch(`${PONTE_DMASTER_URL_PADRAO}/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Ponte-Token": chave },
        body: JSON.stringify({
          filtroJanela: ponteFiltroJanela.trim() || "DMaster",
          modoQuantidade: ponteModoQtd,
          impressora: ponteImpressora.trim(),
          modoImpressao: ponteModoImpressao,
          bloquearEntrada: ponteBloquearEntrada,
        }),
      });
      const dados = await resp.json().catch(() => null) as StatusPonteDMaster & { erro?: string } | null;
      if (!resp.ok || !dados?.ok) {
        setPonteAvisoConfig(mensagemErroPonte(dados?.erro));
        return;
      }
      setPonteStatus((atual) => ({ ...(atual ?? { ok: true }), ...dados, autenticado: true }));
      setPonteAvisoConfig(
        dados.janelaEncontrada
          ? `Configuração salva! Janela ativa: "${dados.tituloJanela ?? dados.filtroJanela}".`
          : `Configuração salva! Abra o DMaster ("${dados.filtroJanela}") para lançar pedidos.`,
      );
    } catch {
      setPonteAvisoConfig("Não foi possível salvar na Ponte DMaster. Verifique se ela está aberta.");
    } finally {
      setPonteSalvandoConfig(false);
    }
  }, [ponteToken, ponteFiltroJanela, ponteModoQtd, ponteImpressora, ponteModoImpressao, ponteBloquearEntrada]);

  const lancarNoDMaster = useCallback(async (pedido: PreVendaOperacional, forcarReenvio = false) => {
    const chave = ponteToken.trim();
    if (!chave) {
      setAjustesAberto(true);
      setPonteAvisoConfig("Cole a chave exibida em Iniciar-Ponte-DMaster.bat e clique em Testar conexão.");
      setPonteFeedback({ pedidoId: pedido.id, ok: false, texto: "Configure a chave da Ponte DMaster em Ajustes (topo direito)." });
      return;
    }
    if (ponteLancados[pedido.id] && !forcarReenvio) {
      setConfirmandoRelancarId(pedido.id);
      return;
    }
    setConfirmandoRelancarId(null);

    const preparo = prepararItensParaPonte(pedido.itens, pedido.logistica.itens, {
      modo: pedido.modo,
      taxaEntregaCentavos: pedido.taxaEntregaCentavos,
    });
    if (preparo.itensValidos.length === 0) {
      setPonteFeedback({ pedidoId: pedido.id, ok: false, texto: mensagemErroPonte("sem_itens") });
      if (somAtivo) tocarAlertaSonoro("erro");
      return;
    }

    setPonteLancandoId(pedido.id);
    setPonteFeedback({
      pedidoId: pedido.id,
      ok: true,
      texto: `Lançando ${preparo.itensValidos.length} item(ns) (${preparo.totalUnidades} un.) no DMaster… Aperte ESC para interromper.`,
    });

    try {
      const resp = await fetch(`${PONTE_DMASTER_URL_PADRAO}/lancar`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Ponte-Token": chave },
        body: JSON.stringify({
          codigoPedido: pedido.codigo,
          itens: preparo.itensValidos,
        }),
      });
      const dados = await resp.json().catch(() => null) as RespostaLancamentoPonte | null;
      if (!resp.ok || !dados?.ok) {
        const msg = mensagemErroPonte(dados?.erro, dados?.filtroJanela);
        setPonteFeedback({ pedidoId: pedido.id, ok: false, texto: msg });
        if (somAtivo) tocarAlertaSonoro("erro");
        return;
      }

      setPonteLancados((atual) => {
        const proximo = { ...atual, [pedido.id]: true };
        try { window.sessionStorage.setItem(CHAVE_PONTE_LANCADOS, JSON.stringify(proximo)); } catch { /* ignore */ }
        return proximo;
      });
      const avisoSemEan = preparo.semEan.length > 0
        ? ` Lançar manualmente (sem EAN): ${preparo.semEan.map((x) => `${x.quantidade}× ${x.nome}`).join(", ")}.`
        : "";
      setPonteFeedback({
        pedidoId: pedido.id,
        ok: true,
        texto: `✓ ${dados.lancados ?? preparo.itensValidos.length} item(ns) (${dados.unidadesLancadas ?? preparo.totalUnidades} un.) lançados no DMaster.${avisoSemEan}`,
      });
      if (somAtivo) tocarAlertaSonoro("ok");
    } catch {
      setPonteFeedback({ pedidoId: pedido.id, ok: false, texto: mensagemErroPonte() });
      if (somAtivo) tocarAlertaSonoro("erro");
    } finally {
      setPonteLancandoId(null);
    }
  }, [ponteToken, ponteLancados, somAtivo]);

  useEffect(() => {
    try {
      const respSalvo = window.localStorage.getItem(CHAVE_RESPONSAVEL)?.trim();
      if (respSalvo) setResponsavel(respSalvo);
      const somSalvo = window.localStorage.getItem(CHAVE_SOM);
      if (somSalvo === "0") setSomAtivo(false);
      const printSilSalvo = window.localStorage.getItem(CHAVE_IMPRESSAO_SILENCIOSA);
      if (printSilSalvo === "0") setImpressaoSilenciosa(false);
      const autoProntoSalvo = window.localStorage.getItem(CHAVE_AUTO_PRONTO);
      if (autoProntoSalvo === "0") setAutoProntoAoBipar(false);
      const autoAvancarSalvo = window.localStorage.getItem(CHAVE_AUTO_AVANCAR);
      if (autoAvancarSalvo === "0") setAutoAvancar(false);
      if (typeof Notification !== "undefined") setNotifPermissao(Notification.permission);
      const params = new URLSearchParams(window.location.search);
      const wppParam = params.get("wpp");
      if (wppParam) {
        const decodificado = decodificarPayloadWhatsapp(wppParam);
        if (decodificado) {
          setPedidoEditando(null);
          setTextoInicialWhatsapp(decodificado);
          setNovoPedidoAberto(true);
        }
        params.delete("wpp");
        const novaQuery = params.toString();
        window.history.replaceState({}, "", `${window.location.pathname}${novaQuery ? `?${novaQuery}` : ""}`);
      }
      const tokenSalvo = window.localStorage.getItem(CHAVE_PONTE_TOKEN)?.trim();
      if (tokenSalvo) {
        setPonteToken(tokenSalvo);
        void verificarPonte(tokenSalvo, true);
      }
      const lancadosRaw = window.sessionStorage.getItem(CHAVE_PONTE_LANCADOS);
      if (lancadosRaw) {
        const parsed = JSON.parse(lancadosRaw) as Record<string, boolean>;
        if (parsed && typeof parsed === "object") setPonteLancados(parsed);
      }
    } catch { /* localStorage/sessionStorage indisponível */ }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function copiarTexto(chave: string, valor: string) {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiadoChave(chave);
      window.setTimeout(() => setCopiadoChave((atual) => (atual === chave ? null : atual)), 2000);
    } catch {
      setErroOperacao("Não foi possível copiar. Selecione o texto e copie manualmente.");
    }
  }

  const carregar = useCallback(async () => {
    if (linkInvalido) {
      setCarregando(false);
      return;
    }
    try {
      const url = pedidoId ? `/api/interno/pre-vendas?pedido=${encodeURIComponent(pedidoId)}` : "/api/interno/pre-vendas";
      const resposta = await fetch(url, { cache: "no-store" });
      if (resposta.redirected || (resposta.headers.get("content-type") ?? "").includes("text/html")) {
        router.push(`/interno/entrar?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const dados = await resposta.json() as { ok?: boolean; erro?: string; preVendas?: PreVendaOperacional[] };
      if (!resposta.ok || !dados.ok) throw new Error(dados.erro ?? "Não foi possível carregar a fila.");
      const listaNova = Array.isArray(dados.preVendas) ? dados.preVendas : [];
      const abertosNovos = listaNova.filter((p) => p.status !== "cancelada" && p.status !== "concluida" && p.logistica.etapa !== "entregue" && p.logistica.etapa !== "retirado");
      const idsAtuais = new Set(abertosNovos.map((p) => p.id));
      if (idsConhecidosRef.current !== null) {
        const novosChegados = abertosNovos.filter((p) => !idsConhecidosRef.current?.has(p.id));
        if (novosChegados.length > 0) {
          if (somAtivo) tocarAlertaSonoro("novo");
          if (document.hidden && typeof Notification !== "undefined" && Notification.permission === "granted") {
            const primeiro = novosChegados[0];
            try {
              const notif = new Notification(
                novosChegados.length === 1 ? `Novo pedido #${primeiro.codigo}` : `${novosChegados.length} novos pedidos na Separação`,
                {
                  body: `${primeiro.modo === "casa" ? "Entrega" : "Retirada"} · ${primeiro.cliente?.nome ?? "Cliente"}`,
                  tag: "uf-novo-pedido",
                },
              );
              notif.onclick = () => { window.focus(); notif.close(); };
            } catch { /* ignore */ }
          }
        }
      }
      idsConhecidosRef.current = idsAtuais;
      setPedidos((atual) => {
        const mesclada = listaNova.map((remoto) => {
          if ((emSalvamentoRef.current.get(remoto.id) ?? 0) > 0) {
            const local = atual.find((p) => p.id === remoto.id);
            if (local) return { ...remoto, logistica: local.logistica };
          }
          versaoLogisticaRef.current.set(remoto.id, remoto.logistica.atualizadoEm);
          return remoto;
        });
        pedidosRef.current = mesclada;
        return mesclada;
      });
      setErro("");
    } catch {
      setErro("Não foi possível carregar a fila de separação. Confira a conexão e tente atualizar.");
    } finally {
      setCarregando(false);
    }
  }, [router, somAtivo, pedidoId, linkInvalido]);

  useEffect(() => {
    const inicio = window.setTimeout(() => void carregar(), 0);
    const intervalo = window.setInterval(() => {
      if (!document.hidden) void carregar();
    }, 20_000);
    const relogio = window.setInterval(() => setAgoraMs(Date.now()), 15_000);
    const aoVoltar = () => {
      if (!document.hidden) {
        setAgoraMs(Date.now());
        void carregar();
      }
    };
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      window.clearTimeout(inicio);
      window.clearInterval(intervalo);
      window.clearInterval(relogio);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [carregar]);

  const abertos = useMemo(() => pedidos
    .filter((p) => p.status !== "cancelada" && p.status !== "concluida" && p.logistica.etapa !== "entregue" && p.logistica.etapa !== "retirado")
    .sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm)), [pedidos]);

  useEffect(() => {
    if (tituloOriginalRef.current === null) tituloOriginalRef.current = document.title;
    document.title = abertos.length > 0 ? `(${abertos.length}) Separação | União Farma` : (tituloOriginalRef.current || "Separação de pedidos | Área interna");
    return () => {
      if (tituloOriginalRef.current) document.title = tituloOriginalRef.current;
    };
  }, [abertos.length]);

  const filaASeparar = useMemo(
    () => abertos.filter((p) => !ETAPAS_PRONTAS.has(p.logistica.etapa) && p.logistica.etapa !== "aguardando_cliente"),
    [abertos],
  );
  const prontosEntrega = useMemo(
    () => abertos.filter((p) => p.modo === "casa" && ETAPAS_PRONTAS.has(p.logistica.etapa)),
    [abertos],
  );
  const pedidosMotoboyEscolhidos = useMemo(
    () => prontosEntrega.filter((p) => motoboySelecionados[p.id] !== false),
    [prontosEntrega, motoboySelecionados],
  );
  const resumoMotoboy = useMemo(() => resumirLoteMotoboy(pedidosMotoboyEscolhidos), [pedidosMotoboyEscolhidos]);
  const itensPrateleira = useMemo(() => agruparItensPrateleira(filaASeparar), [filaASeparar]);
  const prateleiraPorSetor = useMemo(() => {
    const grupos = ORDEM_SETORES_PRATELEIRA.map((setor) => ({
      setor,
      itens: itensPrateleira.filter((it) => it.setor === setor),
    })).filter((g) => g.itens.length > 0);
    return grupos;
  }, [itensPrateleira]);
  const totalUnidadesPrateleira = useMemo(() => itensPrateleira.reduce((soma, item) => soma + item.quantidadeTotal, 0), [itensPrateleira]);
  const totalPegosLote = useMemo(() => itensPrateleira.filter((it) => lotePegos[it.chave]).length, [itensPrateleira, lotePegos]);
  const noHistorico = aba === "concluidos" || aba === "cancelados";

  const filtradosAtivos = useMemo(
    () => filtrarFilaExpedicao(abertos, { etapa: "todas", modo: "todos", busca }),
    [abertos, busca],
  );

  const encerrados = useMemo(() => {
    const porStatus = (status: "concluida" | "cancelada") =>
      filtrarFilaExpedicao(
        pedidos.filter((p) => p.status === status),
        { etapa: "todas", modo: "todos", busca },
      ).sort((a, b) => Date.parse(b.atualizadoEm ?? b.criadoEm) - Date.parse(a.atualizadoEm ?? a.criadoEm));
    return { concluida: porStatus("concluida"), cancelada: porStatus("cancelada") };
  }, [pedidos, busca]);

  const lista = !noHistorico
    ? filtradosAtivos
    : aba === "concluidos"
    ? encerrados.concluida
    : encerrados.cancelada;

  useEffect(() => {
    if (!lista.length) {
      setSelecionadoId(null);
      setMobileDetalheAberto(false);
      return;
    }
    const recemCriado = pedidoRecemCriadoRef.current;
    if (recemCriado && lista.some((p) => p.id === recemCriado)) {
      pedidoRecemCriadoRef.current = null;
      setSelecionadoId(recemCriado);
      setMobileDetalheAberto(true);
      window.setTimeout(() => {
        document.getElementById(`fila-pedido-${recemCriado}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }, 60);
      return;
    }
    if (!selecionadoId || !lista.some((p) => p.id === selecionadoId)) {
      setSelecionadoId(lista[0].id);
    }
  }, [lista, selecionadoId]);

  const pedidoFoco = useMemo(() => lista.find((p) => p.id === selecionadoId) ?? lista[0] ?? null, [lista, selecionadoId]);

  useEffect(() => {
    if (scannerRef.current) scannerRef.current.value = "";
    const burst = scannerBurstRef.current;
    if (burst.timer !== null) {
      window.clearTimeout(burst.timer);
      burst.timer = null;
    }
    burst.teclasRapidas = 0;
    globalScanRef.current.buffer = "";
  }, [pedidoFoco?.id, aba]);

  const salvarLogistica = useCallback((
    pedido: PreVendaOperacional,
    novosItens: PreVendaOperacional["logistica"]["itens"],
    novaEtapa: PreVendaOperacional["logistica"]["etapa"],
    atualizadoEmOverride?: string | null,
  ): Promise<string | null> => {
    const autor = responsavel.trim().length >= 2 ? responsavel.trim().slice(0, 40) : "Equipe";
    const pedidoId = pedido.id;
    const codigoPedido = pedido.codigo;
    const pedidoEditadoEm = pedido.editadoEm ?? null;
    const fallbackAtualizadoEm = pedido.logistica.atualizadoEm;

    setErroOperacao("");
    emSalvamentoRef.current.set(pedidoId, (emSalvamentoRef.current.get(pedidoId) ?? 0) + 1);
    setSalvandoId(pedidoId);

    const atualizarLista = (listaAtual: PreVendaOperacional[]) =>
      listaAtual.map((p) => p.id === pedidoId ? {
        ...p,
        logistica: { ...p.logistica, etapa: novaEtapa, itens: novosItens, responsavel: autor },
      } : p);
    pedidosRef.current = atualizarLista(pedidosRef.current);
    setPedidos((atual) => {
      const proxima = atualizarLista(atual);
      pedidosRef.current = proxima;
      return proxima;
    });

    const anterior = filaSalvarRef.current.get(pedidoId) ?? Promise.resolve(null);
    const tarefa = anterior.catch(() => null).then(async (): Promise<string | null> => {
      try {
        const versaoAtual = atualizadoEmOverride !== undefined
          ? atualizadoEmOverride
          : (versaoLogisticaRef.current.has(pedidoId) ? versaoLogisticaRef.current.get(pedidoId) ?? null : fallbackAtualizadoEm);
        const resposta = await fetch("/api/interno/logistica", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: pedidoId,
            pedidoEditadoEm,
            etapa: novaEtapa,
            itens: novosItens,
            responsavel: autor,
            atualizadoEm: versaoAtual,
          }),
        });
        const dados = await resposta.json().catch(() => null) as {
          ok?: boolean;
          erro?: string;
          atualizadoEm?: string;
          etapa?: PreVendaOperacional["logistica"]["etapa"];
          itens?: PreVendaOperacional["logistica"]["itens"];
          responsavel?: string;
          historico?: PreVendaOperacional["logistica"]["historico"];
        } | null;
        if (!resposta.ok || !dados?.ok) {
          if (dados?.erro === "pedido_alterado" || dados?.erro === "itens_alterados") {
            setErroOperacao("Outra pessoa atualizou este pedido. A fila foi recarregada.");
            emSalvamentoRef.current.set(pedidoId, 0);
            await carregar();
            return null;
          }
          throw new Error(dados?.erro ?? "falhou");
        }
        const novoAtualizado = dados.atualizadoEm ?? versaoAtual ?? new Date().toISOString();
        versaoLogisticaRef.current.set(pedidoId, novoAtualizado);
        const restantes = (emSalvamentoRef.current.get(pedidoId) ?? 1) - 1;
        if (restantes <= 0) {
          setPedidos((atual) => {
            const proxima = atual.map((p) => p.id === pedidoId ? {
              ...p,
              logistica: {
                etapa: dados.etapa ?? novaEtapa,
                itens: dados.itens ?? novosItens,
                responsavel: dados.responsavel ?? autor,
                atualizadoEm: novoAtualizado,
                historico: dados.historico ?? p.logistica.historico,
              },
            } : p);
            pedidosRef.current = proxima;
            return proxima;
          });
        }
        return novoAtualizado;
      } catch {
        setErroOperacao(`Não foi possível salvar a separação do pedido #${codigoPedido}.`);
        emSalvamentoRef.current.set(pedidoId, 0);
        await carregar();
        return null;
      } finally {
        const restantes = Math.max(0, (emSalvamentoRef.current.get(pedidoId) ?? 1) - 1);
        if (restantes === 0) {
          emSalvamentoRef.current.delete(pedidoId);
          setSalvandoId((atual) => (atual === pedidoId ? null : atual));
        } else {
          emSalvamentoRef.current.set(pedidoId, restantes);
        }
      }
    });

    filaSalvarRef.current.set(pedidoId, tarefa);
    return tarefa;
  }, [responsavel, carregar]);

  const marcarItemEmFalta = useCallback(async (pedido: PreVendaOperacional, indice: number, faltaUrl: string) => {
    const novosItens = pedido.itens.map((_, i) => {
      const atual = pedido.logistica.itens[i] ?? { estado: "pendente" as const, nota: "" };
      if (i !== indice) return atual;
      return { estado: "indisponivel" as const, nota: atual.nota.trim().length >= 2 ? atual.nota : "Em falta — aguardando cliente" };
    });
    let atualizado = pedido.logistica.atualizadoEm;
    if (pedido.logistica.etapa === "pendente") {
      const passo1 = await salvarLogistica(pedido, novosItens, "separando", atualizado);
      if (!passo1) return;
      atualizado = passo1;
    }
    const ok = await salvarLogistica(pedido, novosItens, "aguardando_cliente", atualizado);
    if (ok) {
      window.open(faltaUrl, "_blank", "noopener,noreferrer");
      setMobileDetalheAberto(false);
    }
  }, [salvarLogistica]);

  const retomarSeparacao = useCallback(async (pedido: PreVendaOperacional) => {
    const novosItens = pedido.itens.map((_, i) => {
      const atual = pedido.logistica.itens[i] ?? { estado: "pendente" as const, nota: "" };
      return atual.estado === "indisponivel" ? { estado: "pendente" as const, nota: "" } : atual;
    });
    const ok = await salvarLogistica(pedido, novosItens, "separando");
    if (ok) {
      setAba("a_separar");
      setSelecionadoId(pedido.id);
    }
  }, [salvarLogistica]);

  const darBaixaLote = useCallback(async () => {
    const selecionados = itensPrateleira.filter((it) => lotePegos[it.chave]);
    if (!selecionados.length) return;
    setDandoBaixaLote(true);
    setAvisoLote("");
    try {
      const indicesPorPedido = new Map<string, Set<number>>();
      for (const item of selecionados) {
        for (const p of item.pedidos) {
          const conj = indicesPorPedido.get(p.id) ?? new Set<number>();
          conj.add(p.indice);
          indicesPorPedido.set(p.id, conj);
        }
      }
      let atualizados = 0;
      for (const [pedidoId, indices] of indicesPorPedido.entries()) {
        const pedido = pedidos.find((p) => p.id === pedidoId);
        if (!pedido) continue;
        const novosItens = pedido.itens.map((_, i) => {
          const atual = pedido.logistica.itens[i] ?? { estado: "pendente" as const, nota: "" };
          return indices.has(i) ? { estado: "separado" as const, nota: atual.nota } : atual;
        });
        const novaEtapa = proximaEtapaSeparacao(pedido.logistica.etapa, novosItens, false);
        const ok = await salvarLogistica(pedido, novosItens, novaEtapa);
        if (ok) atualizados++;
      }
      setLotePegos((atual) => {
        const proximo = { ...atual };
        for (const item of selecionados) delete proximo[item.chave];
        return proximo;
      });
      setAvisoLote(`Baixa registrada em ${atualizados} pedido${atualizados === 1 ? "" : "s"}!`);
      if (somAtivo) tocarAlertaSonoro("ok");
    } finally {
      setDandoBaixaLote(false);
    }
  }, [itensPrateleira, lotePegos, pedidos, salvarLogistica, somAtivo]);

  const avancarParaProximoPendente = useCallback((idAtual: string) => {
    if (!autoAvancar) return;
    const candidatos = pedidosRef.current
      .filter((p) => p.id !== idAtual && p.status !== "cancelada" && p.status !== "concluida" && p.logistica.etapa !== "entregue" && p.logistica.etapa !== "retirado")
      .sort((a, b) => Date.parse(a.criadoEm) - Date.parse(b.criadoEm));
    const proximo = candidatos.find((p) => !ETAPAS_PRONTAS.has(p.logistica.etapa) && p.logistica.etapa !== "aguardando_cliente") ?? candidatos[0];
    if (proximo) {
      setSelecionadoId(proximo.id);
      setScannerStatus(null);
      window.setTimeout(() => {
        document.getElementById(`fila-pedido-${proximo.id}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }, 60);
    }
  }, [autoAvancar]);

  const enviarImpressaoPonteOuNavegador = useCallback((
    html: string,
    rawBytes: Uint8Array | null,
    mensagemSucesso: string,
    pedidoIdFeedback?: string,
  ) => {
    const chave = ponteToken.trim();
    const podeSilenciosa = Boolean(impressaoSilenciosa && chave && ponteStatus?.autenticado);

    const tentarHtmlSilencioso = () => {
      if (podeSilenciosa && ponteStatus?.suportaImpressaoSilenciosa) {
        void fetch(`${PONTE_DMASTER_URL_PADRAO}/imprimir`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Ponte-Token": chave },
          body: JSON.stringify({ html, impressora: ponteImpressora }),
        })
          .then(async (resp) => {
            const dados = await resp.json().catch(() => null) as { ok?: boolean } | null;
            if (!resp.ok || !dados?.ok) throw new Error("falha_silenciosa");
            if (pedidoIdFeedback) setPonteFeedback({ pedidoId: pedidoIdFeedback, ok: true, texto: mensagemSucesso });
          })
          .catch(() => imprimirHtmlEtiqueta(html));
        return;
      }
      imprimirHtmlEtiqueta(html);
    };

    if (podeSilenciosa && ponteStatus?.suportaEscPosRaw && ponteModoImpressao === "escpos" && rawBytes) {
      void fetch(`${PONTE_DMASTER_URL_PADRAO}/imprimir-raw`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Ponte-Token": chave },
        body: JSON.stringify({ rawBase64: bytesParaBase64(rawBytes), impressora: ponteImpressora }),
      })
        .then(async (resp) => {
          const dados = await resp.json().catch(() => null) as { ok?: boolean } | null;
          if (!resp.ok || !dados?.ok) throw new Error("falha_raw");
          if (pedidoIdFeedback) setPonteFeedback({ pedidoId: pedidoIdFeedback, ok: true, texto: `${mensagemSucesso} (ESC/POS)` });
        })
        .catch(() => tentarHtmlSilencioso());
      return;
    }

    tentarHtmlSilencioso();
  }, [impressaoSilenciosa, ponteToken, ponteStatus, ponteImpressora, ponteModoImpressao]);

  const imprimirEtiquetaPedido = useCallback((pedido: PreVendaOperacional) => {
    const totalPedido = pedido.totalCentavos + (pedido.modo === "casa" ? pedido.taxaEntregaCentavos ?? 0 : 0);
    const semTrocoInformado = /sem troco/i.test(pedido.cliente?.pagamento ?? "");
    const troco = trocoCalculado(valorPagoDoPagamento(pedido.cliente?.pagamento), totalPedido);
    const opcoes = opcoesEtiquetaDoPedido({
      modo: pedido.modo,
      pagamento: pedido.cliente?.pagamento,
      trocoCentavos: semTrocoInformado ? 0 : troco !== null && troco >= 0 ? troco : null,
      receita: pedido.alertasFarmacia?.receita,
      geladeira: pedido.alertasFarmacia?.geladeira,
    });
    const dadosEtiqueta = {
      codigo: pedido.codigo,
      unidade: pedido.unidade,
      modo: pedido.modo,
      criadoEm: pedido.criadoEm,
      totalCentavos: totalPedido,
      responsavel: pedido.logistica.responsavel || responsavel,
      cliente: pedido.cliente,
      itens: pedido.itens.map((item, i) => ({
        nome: item.nome,
        quantidade: item.quantidade,
        estado: pedido.logistica.itens[i]?.estado ?? "pendente",
        nota: pedido.logistica.itens[i]?.nota ?? "",
      })),
      opcoes,
    };
    const html = gerarHtmlEtiquetaSacola(dadosEtiqueta);
    const raw = gerarEscPosEtiquetaSacola(dadosEtiqueta);
    enviarImpressaoPonteOuNavegador(
      html,
      raw,
      `✓ Etiqueta #${pedido.codigo} enviada direto para a impressora térmica.`,
      pedido.id,
    );
  }, [responsavel, enviarImpressaoPonteOuNavegador]);

  const imprimirRomaneioMotoboy = useCallback(() => {
    if (resumoMotoboy.quantidade === 0) return;
    const html = gerarHtmlRomaneioMotoboy(resumoMotoboy, responsavel);
    const raw = gerarEscPosRomaneioMotoboy(resumoMotoboy, responsavel);
    enviarImpressaoPonteOuNavegador(html, raw, `✓ Romaneio de ${resumoMotoboy.quantidade} entrega(s) impresso.`);
  }, [resumoMotoboy, responsavel, enviarImpressaoPonteOuNavegador]);

  const despacharLoteMotoboy = useCallback(async (imprimirAntes: boolean) => {
    if (pedidosMotoboyEscolhidos.length === 0) return;
    setDespachandoMotoboy(true);
    setErroOperacao("");
    try {
      if (imprimirAntes) imprimirRomaneioMotoboy();
      const agora = new Date().toISOString();
      const concluidosIds = new Set<string>();
      for (const pedido of pedidosMotoboyEscolhidos) {
        const resp = await fetch("/api/interno/pre-vendas", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: pedido.id, status: "concluida" }),
        });
        const dados = await resp.json().catch(() => null) as { ok?: boolean } | null;
        if (resp.ok && dados?.ok) concluidosIds.add(pedido.id);
      }
      if (concluidosIds.size > 0) {
        setPedidos((atual) => atual.map((item) => (concluidosIds.has(item.id) ? { ...item, status: "concluida", atualizadoEm: agora, cliente: undefined } : item)));
        if (somAtivo) tocarAlertaSonoro("ok");
      }
      setMotoboyAberto(false);
      setMotoboySelecionados({});
    } catch {
      setErroOperacao("Não foi possível concluir todos os pedidos do romaneio. Verifique a fila.");
    } finally {
      setDespachandoMotoboy(false);
    }
  }, [pedidosMotoboyEscolhidos, imprimirRomaneioMotoboy, somAtivo]);

  const alternarItem = useCallback(async (pedido: PreVendaOperacional, indice: number, marcado: boolean, permitirAutoPronto = false) => {
    const pedidoAtual = pedidosRef.current.find((p) => p.id === pedido.id) ?? pedido;
    const chave = `${pedidoAtual.id}-${indice}`;
    if (!marcado && bipadosRef.current[chave]) {
      delete bipadosRef.current[chave];
      setBipados({ ...bipadosRef.current });
    }
    const novosItens = pedidoAtual.itens.map((_, i) => {
      const atual = pedidoAtual.logistica.itens[i] ?? { estado: "pendente" as const, nota: "" };
      if (i !== indice) return atual;
      return { estado: marcado ? "separado" as const : "pendente" as const, nota: marcado ? atual.nota : "" };
    });
    const novaEtapa = proximaEtapaSeparacao(pedidoAtual.logistica.etapa, novosItens, permitirAutoPronto);
    const ok = await salvarLogistica(pedidoAtual, novosItens, novaEtapa);
    if (ok && permitirAutoPronto && novaEtapa === "pronto") {
      setScannerStatus({ ok: true, texto: `✓ Todos os itens separados! Pedido #${pedidoAtual.codigo} marcado como Pronto.` });
      if (pedidoAtual.modo === "casa" && impressaoSilenciosa && ponteStatus?.autenticado && (ponteStatus?.suportaEscPosRaw || ponteStatus?.suportaImpressaoSilenciosa)) {
        imprimirEtiquetaPedido({ ...pedidoAtual, logistica: { ...pedidoAtual.logistica, itens: novosItens, etapa: novaEtapa } });
      }
      if (autoAvancar) {
        window.setTimeout(() => avancarParaProximoPendente(pedidoAtual.id), 450);
      }
    }
  }, [salvarLogistica, impressaoSilenciosa, ponteStatus, imprimirEtiquetaPedido, autoAvancar, avancarParaProximoPendente]);

  const lancarEImprimir = useCallback(async (pedido: PreVendaOperacional) => {
    if (pedido.modo === "casa") {
      imprimirEtiquetaPedido(pedido);
    }
    await lancarNoDMaster(pedido);
  }, [imprimirEtiquetaPedido, lancarNoDMaster]);

  const concluirSeparacao = useCallback(async (pedido: PreVendaOperacional, imprimir: boolean) => {
    const novosItens = pedido.itens.map((_, i) => {
      const atual = pedido.logistica.itens[i];
      if (atual?.estado === "substituido") return atual;
      return { estado: "separado" as const, nota: atual?.nota ?? "" };
    });
    const novaEtapa = pedido.logistica.etapa === "aguardando_cliente" ? "separando" : "pronto";
    const ok = await salvarLogistica(pedido, novosItens, novaEtapa);
    if (ok && imprimir) {
      imprimirEtiquetaPedido({ ...pedido, logistica: { ...pedido.logistica, itens: novosItens, etapa: novaEtapa } });
    }
    if (ok && novaEtapa === "pronto") {
      setScannerStatus(null);
      setMobileDetalheAberto(false);
      avancarParaProximoPendente(pedido.id);
    }
  }, [salvarLogistica, imprimirEtiquetaPedido, avancarParaProximoPendente]);

  const encerrar = useCallback(async (pedido: PreVendaOperacional, status: "concluida" | "cancelada") => {
    setConcluindoId(pedido.id);
    setErroOperacao("");
    try {
      const resposta = await fetch("/api/interno/pre-vendas", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: pedido.id, status }),
      });
      const dados = await resposta.json().catch(() => null) as { ok?: boolean } | null;
      if (!resposta.ok || !dados?.ok) throw new Error("falhou");
      const agora = new Date().toISOString();
      setPedidos((atual) => atual.map((item) => (item.id === pedido.id ? { ...item, status, atualizadoEm: agora, cliente: status === "concluida" ? undefined : item.cliente } : item)));
      setMobileDetalheAberto(false);
    } catch {
      setErroOperacao(`Não foi possível ${status === "concluida" ? "finalizar" : "cancelar"} o pedido #${pedido.codigo}. Tente de novo.`);
    } finally {
      setConcluindoId(null);
    }
  }, []);

  const tentarFinalizar = useCallback((pedido: PreVendaOperacional) => {
    const pendentes = pedido.itens.filter((_, i) => {
      const estado = pedido.logistica.itens[i]?.estado;
      return estado !== "separado" && estado !== "substituido";
    }).length;
    if (pendentes > 0) {
      setConfirmandoConcluirId(pedido.id);
      return;
    }
    void encerrar(pedido, "concluida");
  }, [encerrar]);

  const processarCodigoLido = useCallback((pedidoBase: PreVendaOperacional, valorBruto: string, manterFoco = false) => {
    const codigoLido = valorBruto.trim().replace(/\D/g, "");
    if (!codigoLido) return;
    const pedido = pedidosRef.current.find((p) => p.id === pedidoBase.id) ?? pedidoBase;

    const indiceAlvo = pedido.itens.findIndex((item, i) => {
      if (!codigosBarrasIguais(item.ean, codigoLido)) return false;
      const estado = pedido.logistica.itens[i]?.estado;
      return estado !== "separado" && estado !== "substituido";
    });

    if (indiceAlvo === -1) {
      const jaSeparado = pedido.itens.some((item) => codigosBarrasIguais(item.ean, codigoLido));
      const texto = jaSeparado
        ? `Este produto já foi separado no pedido #${pedido.codigo}.`
        : `Código ${codigoLido} não faz parte deste pedido.`;
      setScannerStatus({ ok: false, texto });
      if (somAtivo) tocarAlertaSonoro("erro");
      if (manterFoco) scannerRef.current?.focus();
      return;
    }

    const item = pedido.itens[indiceAlvo];
    const chave = `${pedido.id}-${indiceAlvo}`;
    const contagem = (bipadosRef.current[chave] ?? 0) + 1;
    bipadosRef.current[chave] = contagem;
    setBipados({ ...bipadosRef.current });

    if (contagem >= item.quantidade) {
      setScannerStatus({ ok: true, texto: `Separado: ${item.nome} (${contagem}/${item.quantidade})` });
      if (somAtivo) tocarAlertaSonoro("ok");
      void alternarItem(pedido, indiceAlvo, true, autoProntoAoBipar);
    } else {
      setScannerStatus({ ok: true, texto: `Faltam ${item.quantidade - contagem} unidade(s) de ${item.nome}` });
      if (somAtivo) tocarAlertaSonoro("ok");
    }
    if (manterFoco) scannerRef.current?.focus();
  }, [somAtivo, alternarItem, autoProntoAoBipar]);

  const dispararLeituraInput = useCallback((pedido: PreVendaOperacional) => {
    const burst = scannerBurstRef.current;
    if (burst.timer !== null) {
      window.clearTimeout(burst.timer);
      burst.timer = null;
    }
    burst.teclasRapidas = 0;
    const input = scannerRef.current;
    const valor = input?.value ?? "";
    if (input) input.value = "";
    if (valor.trim()) processarCodigoLido(pedido, valor, true);
  }, [processarCodigoLido]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      const emCampo = Boolean(alvo && (alvo.tagName === "INPUT" || alvo.tagName === "TEXTAREA" || alvo.tagName === "SELECT" || alvo.isContentEditable));
      if (emCampo) return;

      // Captura global do leitor USB quando o operador está na aba "1. Separar" mesmo sem clicar no campo
      if (pedidoFoco && aba === "a_separar" && !loteAberto && !fotoAmpliada && !novoPedidoAberto && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const agora = performance.now();
        const gs = globalScanRef.current;
        if (/^[0-9]$/.test(e.key)) {
          if (agora - gs.ultimaTeclaMs > 90) gs.buffer = "";
          gs.buffer += e.key;
          gs.ultimaTeclaMs = agora;
          return;
        }
        if ((e.key === "Enter" || e.key === "Tab") && gs.buffer.length >= 8 && agora - gs.ultimaTeclaMs < 140) {
          e.preventDefault();
          const lido = gs.buffer;
          gs.buffer = "";
          processarCodigoLido(pedidoFoco, lido, false);
          return;
        }
        if (gs.buffer) gs.buffer = "";
      }

      if (e.key === "F2" && !novoPedidoAberto && !motoboyAberto) {
        e.preventDefault();
        setPedidoEditando(null);
        setTextoInicialWhatsapp(null);
        setNovoPedidoAberto(true);
        return;
      }
      if (e.key === "F4" && pedidoFoco && !noHistorico && !novoPedidoAberto && !motoboyAberto && ponteLancandoId === null) {
        e.preventDefault();
        if (pedidoFoco.modo === "casa" && ponteStatus?.autenticado) {
          void lancarEImprimir(pedidoFoco);
        } else {
          void lancarNoDMaster(pedidoFoco);
        }
        return;
      }
      if (e.key === "F8" && pedidoFoco && !noHistorico && !novoPedidoAberto && !motoboyAberto) {
        e.preventDefault();
        tentarFinalizar(pedidoFoco);
        return;
      }
      if (e.key === "F9" && !noHistorico && prontosEntrega.length > 0 && !novoPedidoAberto) {
        e.preventDefault();
        setMotoboyAberto((v) => !v);
        return;
      }

      if (e.key === "/") {
        e.preventDefault();
        buscaRef.current?.focus();
      } else if ((e.key === "b" || e.key === "B") && pedidoFoco && aba === "a_separar") {
        e.preventDefault();
        scannerRef.current?.focus();
      } else if ((e.key === "p" || e.key === "P") && pedidoFoco && !noHistorico) {
        e.preventDefault();
        imprimirEtiquetaPedido(pedidoFoco);
      } else if (e.key === "ArrowDown" && lista.length > 1 && pedidoFoco) {
        e.preventDefault();
        const pos = lista.findIndex((p) => p.id === pedidoFoco.id);
        const prox = lista[(pos + 1) % lista.length];
        if (prox) { setSelecionadoId(prox.id); setScannerStatus(null); }
      } else if (e.key === "ArrowUp" && lista.length > 1 && pedidoFoco) {
        e.preventDefault();
        const pos = lista.findIndex((p) => p.id === pedidoFoco.id);
        const ant = lista[(pos - 1 + lista.length) % lista.length];
        if (ant) { setSelecionadoId(ant.id); setScannerStatus(null); }
      }
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [lista, pedidoFoco, aba, loteAberto, fotoAmpliada, novoPedidoAberto, motoboyAberto, noHistorico, ponteLancandoId, ponteStatus, prontosEntrega.length, imprimirEtiquetaPedido, processarCodigoLido, lancarEImprimir, lancarNoDMaster, tentarFinalizar]);

  const pedidoCancelando = confirmandoCancelarId ? pedidos.find((p) => p.id === confirmandoCancelarId) ?? null : null;
  const pedidoConcluindoConfirm = confirmandoConcluirId ? pedidos.find((p) => p.id === confirmandoConcluirId) ?? null : null;

  const renderDetalhe = (pedido: PreVendaOperacional) => {
    const totalPedido = pedido.totalCentavos + (pedido.modo === "casa" ? pedido.taxaEntregaCentavos ?? 0 : 0);
    const troco = trocoCalculado(valorPagoDoPagamento(pedido.cliente?.pagamento), totalPedido);
    const sla = classificarSla(pedido.criadoEm, agoraMs);
    const marcados = pedido.itens.filter((_, i) => {
      const estado = pedido.logistica.itens[i]?.estado;
      return estado === "separado" || estado === "substituido";
    }).length;
    const totalItens = pedido.itens.length;
    const tudoSeparado = marcados === totalItens && totalItens > 0;
    const whatsappCliente = linkWhatsappCliente(pedido.cliente?.telefone);
    const pixEntrega = pedido.modo === "casa" && /\bpix\b/i.test(pedido.cliente?.pagamento ?? "");
    const cartaoEntrega = pedido.modo === "casa" && /cart[aã]o|d[eé]bito|cr[eé]dito/i.test(pedido.cliente?.pagamento ?? "");
    const dinheiroSemTroco = pedido.modo === "casa" && /dinheiro/i.test(pedido.cliente?.pagamento ?? "") && /sem troco/i.test(pedido.cliente?.pagamento ?? "");
    const emProntos = !noHistorico && ETAPAS_PRONTAS.has(pedido.logistica.etapa);
    const emAguardando = !noHistorico && pedido.logistica.etapa === "aguardando_cliente";
    const emSeparacao = !noHistorico && !emProntos && !emAguardando;

    return (
      <article className="sep-detalhe-card">
        <button
          type="button"
          className="sep-voltar-mobile"
          onClick={() => setMobileDetalheAberto(false)}
        >
          ← Voltar para a fila ({lista.length})
        </button>

        {/* Bloco 1: Contexto em 1 segundo */}
        <header className="sep-detalhe-topo">
          <div className="sep-detalhe-titulo-row">
            <div className="sep-detalhe-titulo">
              <span className="sep-codigo-grande">#{pedido.codigo}</span>
              <span className={pedido.modo === "casa" ? "pvenda-modo-selo pvenda-modo-casa" : "pvenda-modo-selo"}>
                {pedido.modo === "casa" ? "ENTREGA" : "RETIRADA"}
              </span>
              {!noHistorico ? (
                <span className={`pvenda-sla pvenda-sla-${sla.nivel}`}>há {tempoSlaLegivel(sla.minutos)}</span>
              ) : null}
            </div>
            {!noHistorico ? (
              <button
                type="button"
                className="pvenda-mini-btn"
                onClick={() => {
                  setPedidoEditando(pedido);
                  setNovoPedidoAberto(true);
                }}
              >
                Editar pedido
              </button>
            ) : null}
          </div>
          <p className="sep-detalhe-sub">
            {dataHora(pedido.criadoEm)} · {UNIDADE[pedido.unidade] ?? pedido.unidade}
            {pedido.cliente?.nome ? <> · <strong>{pedido.cliente.nome}</strong></> : null}
          </p>
        </header>

        {/* Alertas críticos (só aparecem se existirem) */}
        {!noHistorico && (pedido.alertasFarmacia?.receita || pedido.alertasFarmacia?.geladeira || pixEntrega || cartaoEntrega || dinheiroSemTroco || troco !== null) ? (
          <div className="sep-alertas-barra">
            {pedido.alertasFarmacia?.receita ? <span className="sep-alerta-amarelo">Receita / Controlado · conferir antes de entregar</span> : null}
            {pedido.alertasFarmacia?.geladeira ? <span className="sep-alerta-amarelo">Geladeira / Termolábil</span> : null}
            {pixEntrega ? <span className="sep-alerta-amarelo">PIX · Só entregar (não cobrar)</span> : null}
            {cartaoEntrega ? <span className="sep-alerta-amarelo">Levar maquininha · {dinheiro(totalPedido)}</span> : null}
            {troco !== null && troco > 0 ? <span className="sep-alerta-amarelo">Levar troco: {dinheiro(troco)}</span> : null}
            {troco === 0 || dinheiroSemTroco ? <span className="sep-alerta-amarelo">Dinheiro (sem troco)</span> : null}
            {troco !== null && troco < 0 ? <span className="sep-alerta-erro">Valor informado insuficiente (faltam {dinheiro(-troco)})</span> : null}
          </div>
        ) : null}

        {/* Bloco 2: O que pegar */}
        <section className="sep-bloco-itens" aria-label={`Produtos do pedido ${pedido.codigo}`}>
          <div className="sep-bloco-cabeca">
            <h2>{emSeparacao ? "1. Pegue os produtos (clique para riscar)" : "Produtos do pedido"}</h2>
            {!noHistorico ? (
              <span className="sep-progresso-pill" aria-live="polite">
                {marcados}/{totalItens} separado{totalItens === 1 ? "" : "s"}
              </span>
            ) : null}
          </div>

          {emSeparacao ? (
            <form
              className="sep-scanner-form"
              onSubmit={(e) => {
                e.preventDefault();
                dispararLeituraInput(pedido);
              }}
            >
              <label className="sep-scanner-label">
                <span className="pvendas-sr">Passe o leitor de código de barras</span>
                <input
                  ref={scannerRef}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  spellCheck={false}
                  defaultValue=""
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Tab") {
                      if (e.currentTarget.value.trim()) {
                        e.preventDefault();
                        dispararLeituraInput(pedido);
                      }
                      return;
                    }
                    if (/^[0-9]$/.test(e.key)) {
                      const agora = performance.now();
                      const burst = scannerBurstRef.current;
                      if (agora - burst.ultimaTeclaMs < 60) {
                        burst.teclasRapidas += 1;
                      } else {
                        burst.teclasRapidas = 1;
                      }
                      burst.ultimaTeclaMs = agora;
                      if (burst.timer !== null) {
                        window.clearTimeout(burst.timer);
                        burst.timer = null;
                      }
                      if (burst.teclasRapidas >= 8) {
                        burst.timer = window.setTimeout(() => {
                          burst.timer = null;
                          if ((scannerRef.current?.value.replace(/\D/g, "").length ?? 0) >= 8) {
                            dispararLeituraInput(pedido);
                          }
                        }, 130);
                      }
                    }
                  }}
                  placeholder="Passe o leitor de código de barras (pode bipar direto)"
                />
              </label>
              <button type="submit" className="sep-scanner-ok-btn">Conferir</button>
            </form>
          ) : null}

          {scannerStatus ? (
            <p className={scannerStatus.ok ? "pvenda-scanner-ok" : "pvenda-scanner-erro"} role="status">
              {scannerStatus.texto}
            </p>
          ) : null}

          <ul className="sep-itens-lista">
            {pedido.itens.map((item, indice) => {
              const estadoItem = pedido.logistica.itens[indice]?.estado ?? "pendente";
              const separado = estadoItem === "separado" || estadoItem === "substituido";
              const emFalta = estadoItem === "indisponivel";
              const contagemBip = bipados[`${pedido.id}-${indice}`] ?? 0;
              const faltaUrl = linkItemEmFalta(pedido.cliente?.telefone, {
                codigo: pedido.codigo,
                unidade: pedido.unidade,
                itemNome: item.nome,
                nomeCliente: pedido.cliente?.nome,
              });
              return (
                <li key={`${item.nome}-${indice}`} className={!noHistorico && separado ? "sep-item is-separado" : !noHistorico && emFalta ? "sep-item is-falta" : "sep-item"}>
                  {!noHistorico ? (
                    <button
                      type="button"
                      className="sep-item-botao"
                      aria-pressed={separado}
                      onClick={() => void alternarItem(pedido, indice, !separado)}
                    >
                      <span className="sep-check-icone" aria-hidden="true">{separado ? "✓" : ""}</span>
                      {item.foto ? (
                        <img
                          className="sep-item-foto sep-foto-clicavel"
                          src={item.foto}
                          alt=""
                          width={48}
                          height={48}
                          loading="lazy"
                          title="Clique para ampliar a foto"
                          onClick={(e) => {
                            e.stopPropagation();
                            setFotoAmpliada({ src: item.foto!, nome: item.nome, ean: item.ean, quantidade: item.quantidade });
                          }}
                        />
                      ) : (
                        <span className="sep-item-sem-foto" aria-hidden="true">Foto</span>
                      )}
                      <span className={item.quantidade > 1 ? "sep-item-qtd sep-item-qtd-multi" : "sep-item-qtd"}>{item.quantidade}×</span>
                      <span className="sep-item-nome">
                        {item.nome}
                        {emFalta ? <span className="sep-tag-falta">Em falta</span> : null}
                        {item.quantidade > 1 && contagemBip > 0 && !separado ? (
                          <strong className="pvenda-bip-parcial"> ({contagemBip}/{item.quantidade})</strong>
                        ) : null}
                      </span>
                      <strong className="sep-item-preco">{dinheiro(item.precoCentavos * item.quantidade)}</strong>
                    </button>
                  ) : (
                    <div className="sep-item-leitura">
                      {item.foto ? (
                        <img
                          className="sep-item-foto sep-foto-clicavel"
                          src={item.foto}
                          alt=""
                          width={48}
                          height={48}
                          loading="lazy"
                          title="Clique para ampliar a foto"
                          onClick={() => setFotoAmpliada({ src: item.foto!, nome: item.nome, ean: item.ean, quantidade: item.quantidade })}
                        />
                      ) : (
                        <span className="sep-item-sem-foto" aria-hidden="true">Foto</span>
                      )}
                      <span className={item.quantidade > 1 ? "sep-item-qtd sep-item-qtd-multi" : "sep-item-qtd"}>{item.quantidade}×</span>
                      <span className="sep-item-nome">{item.nome}</span>
                      <strong className="sep-item-preco">{dinheiro(item.precoCentavos * item.quantidade)}</strong>
                    </div>
                  )}

                  {!noHistorico ? (
                    <div className="sep-item-extras">
                      {item.ean ? (
                        <>
                          <span className="sep-ean-texto">Código de barras: <strong>{item.ean}</strong></span>
                          <button
                            type="button"
                            className="sep-link-discreto"
                            onClick={() => { if (item.ean) void copiarTexto(`${pedido.id}-${item.ean}`, item.ean); }}
                          >
                            {copiadoChave === `${pedido.id}-${item.ean}` ? "Copiado ✓" : "Copiar código"}
                          </button>
                        </>
                      ) : null}
                      {emSeparacao ? (
                        <button
                          type="button"
                          className="sep-link-discreto sep-link-falta"
                          disabled={salvandoId === pedido.id}
                          onClick={() => void marcarItemEmFalta(pedido, indice, faltaUrl)}
                        >
                          Em falta (avisar cliente)
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>

        {/* Bloco 3: UMA única ação principal óbvia para o passo atual */}
        {emSeparacao ? (
          <section className="sep-acoes-principais" aria-label="Próximo passo">
            <button
              type="button"
              className="sep-btn-principal"
              disabled={salvandoId === pedido.id}
              onClick={() => void concluirSeparacao(pedido, pedido.modo === "casa")}
            >
              {pedido.modo === "casa"
                ? (tudoSeparado ? "Pronto · Imprimir etiqueta" : "Tudo separado · Imprimir etiqueta")
                : (tudoSeparado ? "Pronto para retirada" : "Tudo separado")}
            </button>
            <button
              type="button"
              className={ponteLancados[pedido.id] ? "sep-btn-secundario sep-btn-dmaster-ok" : "sep-btn-secundario sep-btn-dmaster"}
              disabled={ponteLancandoId !== null}
              onClick={() => void lancarNoDMaster(pedido)}
            >
              {ponteLancandoId === pedido.id
                ? "Lançando no DMaster… (ESC)"
                : ponteLancados[pedido.id]
                ? "Lançado no DMaster ✓"
                : "Lançar no DMaster"}
            </button>
          </section>
        ) : emAguardando ? (
          <section className="sep-acoes-principais" aria-label="Aguardando retorno do cliente">
            <button
              type="button"
              className="sep-btn-principal"
              disabled={salvandoId === pedido.id}
              onClick={() => void retomarSeparacao(pedido)}
            >
              Cliente respondeu · Retomar separação
            </button>
            {whatsappCliente ? (
              <a className="sep-btn-secundario" href={whatsappCliente} target="_blank" rel="noopener noreferrer">
                Abrir WhatsApp do cliente
              </a>
            ) : null}
          </section>
        ) : emProntos ? (
          <section className="sep-acoes-principais" aria-label="Finalizar entrega ou retirada">
            {pedido.modo === "casa" ? (
              <>
                {ponteStatus?.autenticado ? (
                  <button
                    type="button"
                    className="sep-btn-principal"
                    disabled={ponteLancandoId !== null}
                    onClick={() => void lancarEImprimir(pedido)}
                  >
                    {ponteLancandoId === pedido.id ? "Lançando e imprimindo… (ESC)" : "Lançar no DMaster + Imprimir"}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={ponteStatus?.autenticado ? "sep-btn-secundario" : "sep-btn-principal"}
                  onClick={() => imprimirEtiquetaPedido(pedido)}
                >
                  Impressão rápida
                </button>
                <button
                  type="button"
                  className={ponteLancados[pedido.id] ? "sep-btn-secundario sep-btn-dmaster-ok" : "sep-btn-secundario sep-btn-dmaster"}
                  disabled={ponteLancandoId !== null}
                  onClick={() => void lancarNoDMaster(pedido)}
                >
                  {ponteLancandoId === pedido.id
                    ? "Lançando no DMaster… (ESC)"
                    : ponteLancados[pedido.id]
                    ? "Lançado no DMaster ✓"
                    : "Lançar no DMaster"}
                </button>
              </>
            ) : (
              <>
                {pedido.linkRetiradaPronta ? (
                  <a className="sep-btn-principal" href={pedido.linkRetiradaPronta} target="_blank" rel="noopener noreferrer">
                    Avisar cliente (WhatsApp)
                  </a>
                ) : null}
                <button
                  type="button"
                  className={ponteLancados[pedido.id] ? "sep-btn-secundario sep-btn-dmaster-ok" : "sep-btn-secundario sep-btn-dmaster"}
                  disabled={ponteLancandoId !== null}
                  onClick={() => void lancarNoDMaster(pedido)}
                >
                  {ponteLancandoId === pedido.id
                    ? "Lançando no DMaster… (ESC)"
                    : ponteLancados[pedido.id]
                    ? "Lançado no DMaster ✓"
                    : "Lançar no DMaster"}
                </button>
              </>
            )}
          </section>
        ) : (
          <p className="sep-historico-status">
            {aba === "concluidos" ? "Finalizado" : "Cancelado"} em {dataHora(pedido.atualizadoEm ?? pedido.criadoEm)}
          </p>
        )}

        {confirmandoRelancarId === pedido.id ? (
          <div className="sep-ponte-confirma" role="alert">
            <span>Este pedido já foi lançado no DMaster nesta sessão. Enviar novamente?</span>
            <div className="sep-ponte-confirma-acoes">
              <button type="button" className="sep-btn-secundario" onClick={() => void lancarNoDMaster(pedido, true)}>
                Sim, lançar de novo
              </button>
              <button type="button" className="sep-btn-secundario" onClick={() => setConfirmandoRelancarId(null)}>
                Cancelar
              </button>
            </div>
          </div>
        ) : null}

        {ponteFeedback?.pedidoId === pedido.id ? (
          <p className={ponteFeedback.ok ? "sep-ponte-ok" : "sep-ponte-erro"} role="status">
            {ponteFeedback.texto}
          </p>
        ) : null}

        {/* Bloco 4: Totais e dados do cliente */}
        <section className="sep-bloco-cliente" aria-label={`Resumo e cliente do pedido ${pedido.codigo}`}>
          <div className="pvenda-valores">
            {pedido.modo === "casa" && (pedido.taxaEntregaCentavos ?? 0) > 0 ? (
              <>
                <p className="pvenda-valor-linha"><span>Produtos</span><span>{dinheiro(pedido.totalCentavos)}</span></p>
                <p className="pvenda-valor-linha"><span>Taxa de entrega</span><span>{dinheiro(pedido.taxaEntregaCentavos ?? 0)}</span></p>
              </>
            ) : null}
            <p className="pvenda-total"><span>Total a receber</span><strong>{dinheiro(totalPedido)}</strong></p>
          </div>

          {aba !== "concluidos" ? (
            <dl className="pvenda-cliente">
              <div><dt>Cliente</dt><dd>{pedido.cliente?.nome ?? SEM_DADO}</dd></div>
              <div>
                <dt>Celular</dt>
                <dd className="pvenda-cliente-acoes">
                  {pedido.cliente?.telefone ? (
                    <>
                      <a href={`tel:+${pedido.cliente.telefone}`}>{telefoneLegivel(pedido.cliente.telefone)}</a>
                      {whatsappCliente ? (
                        <a className="pvenda-mini-btn" href={whatsappCliente} target="_blank" rel="noopener noreferrer">WhatsApp</a>
                      ) : null}
                    </>
                  ) : SEM_DADO}
                </dd>
              </div>
              <div>
                <dt>{pedido.modo === "casa" ? "Endereço" : "Retirada"}</dt>
                <dd className="pvenda-cliente-acoes">
                  <span>{pedido.modo === "casa" ? pedido.cliente?.endereco ?? SEM_DADO : `Na loja ${UNIDADE[pedido.unidade] ?? pedido.unidade}`}</span>
                  {pedido.modo === "casa" && pedido.cliente?.endereco ? (
                    <button
                      type="button"
                      className="pvenda-mini-btn"
                      onClick={() => void copiarTexto(`${pedido.id}-end`, pedido.cliente?.endereco ?? "")}
                    >
                      {copiadoChave === `${pedido.id}-end` ? "Copiado ✓" : "Copiar endereço"}
                    </button>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt>Pagamento</dt>
                <dd>
                  {pedido.cliente?.pagamento ?? SEM_DADO}
                  {pixEntrega ? <strong className="pvenda-so-entregar"> · Só entregar</strong> : null}
                </dd>
              </div>
            </dl>
          ) : null}

          {!noHistorico ? (
            <div className="sep-rodape-risco">
              <button
                type="button"
                className="sep-btn-concluir-texto"
                disabled={concluindoId === pedido.id}
                onClick={() => tentarFinalizar(pedido)}
              >
                {concluindoId === pedido.id ? "Concluindo…" : "Concluir e sair da fila"}
              </button>
              <button
                type="button"
                className="sep-btn-cancelar-texto"
                id={`cancelar-pedido-${pedido.id}`}
                aria-haspopup="dialog"
                disabled={concluindoId === pedido.id}
                onClick={() => setConfirmandoCancelarId(pedido.id)}
              >
                Cancelar este pedido
              </button>
            </div>
          ) : null}
        </section>
      </article>
    );
  };

  return (
    <div className="pvendas-pagina sep-pagina">
      <header className="sep-topo">
        <div className="sep-topo-linha1">
          <h1>Separação{!noHistorico && abertos.length > 0 ? ` (${abertos.length})` : ""}</h1>
          <div className="sep-topo-acoes">
            <button
              type="button"
              className="fila-chip sep-btn-novo-pedido"
              onClick={() => {
                setPedidoEditando(null);
                setTextoInicialWhatsapp(null);
                setNovoPedidoAberto(true);
              }}
            >
              + Novo pedido
            </button>
            {!noHistorico && prontosEntrega.length > 0 ? (
              <button
                type="button"
                className={motoboyAberto ? "fila-chip is-ativo" : "fila-chip sep-btn-motoboy"}
                onClick={() => setMotoboyAberto(true)}
              >
                Motoboy ({prontosEntrega.length})
              </button>
            ) : null}
            {!noHistorico && filaASeparar.length > 0 ? (
              <button
                type="button"
                className={loteAberto ? "fila-chip is-ativo" : "fila-chip"}
                aria-pressed={loteAberto}
                onClick={() => { setLoteAberto((v) => !v); setAvisoLote(""); }}
              >
                Lista de prateleira ({itensPrateleira.length})
              </button>
            ) : null}
            {!noHistorico ? (
              <button type="button" className="fila-chip" onClick={() => { setLoteAberto(false); setAba("concluidos"); setMobileDetalheAberto(false); }}>
                Histórico
              </button>
            ) : null}
            <button
              type="button"
              className={ajustesAberto ? "fila-chip is-ativo" : "fila-chip"}
              aria-expanded={ajustesAberto}
              onClick={() => setAjustesAberto((v) => !v)}
            >
              Ajustes
            </button>
          </div>
        </div>

        {noHistorico ? (
          <div className="sep-topo-linha2">
            <div className="sep-nav-secao">
              <span className="sep-nav-rotulo">Histórico</span>
              <div className="sep-abas-principais" role="group" aria-label="Histórico de pedidos">
                <button
                  type="button"
                  className="fila-chip"
                  onClick={() => { setAba("a_separar"); setMobileDetalheAberto(false); }}
                >
                  ← Voltar para a fila
                </button>
                <button
                  type="button"
                  className={aba === "concluidos" ? "fila-chip is-ativo" : "fila-chip"}
                  aria-pressed={aba === "concluidos"}
                  onClick={() => setAba("concluidos")}
                >
                  Concluídos ({pedidos.filter((p) => p.status === "concluida").length})
                </button>
                <button
                  type="button"
                  className={aba === "cancelados" ? "fila-chip is-ativo" : "fila-chip"}
                  aria-pressed={aba === "cancelados"}
                  onClick={() => setAba("cancelados")}
                >
                  Cancelados ({pedidos.filter((p) => p.status === "cancelada").length})
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </header>

      {ajustesAberto ? (
        <section className="sep-ajustes-painel" aria-label="Ajustes da tela">
          <label className="fila-atendente-campo">
            <span>Seu nome</span>
            <input
              type="text"
              maxLength={40}
              value={responsavel}
              onChange={(e) => {
                const v = e.target.value;
                setResponsavel(v);
                try { window.localStorage.setItem(CHAVE_RESPONSAVEL, v.trim()); } catch { /* ignore */ }
              }}
              placeholder="Nome do atendente"
            />
          </label>
          <button
            type="button"
            className={somAtivo ? "fila-chip is-ativo" : "fila-chip"}
            aria-pressed={somAtivo}
            onClick={() => {
              const proximo = !somAtivo;
              setSomAtivo(proximo);
              try { window.localStorage.setItem(CHAVE_SOM, proximo ? "1" : "0"); } catch { /* ignore */ }
              if (proximo) tocarAlertaSonoro("ok");
            }}
          >
            Som de pedido novo: {somAtivo ? "Ligado" : "Desligado"}
          </button>
          <button
            type="button"
            className={autoProntoAoBipar ? "fila-chip is-ativo" : "fila-chip"}
            aria-pressed={autoProntoAoBipar}
            onClick={() => {
              const proximo = !autoProntoAoBipar;
              setAutoProntoAoBipar(proximo);
              try { window.localStorage.setItem(CHAVE_AUTO_PRONTO, proximo ? "1" : "0"); } catch { /* ignore */ }
            }}
          >
            Auto-pronto ao bipar último item: {autoProntoAoBipar ? "Ligado" : "Desligado"}
          </button>
          <button
            type="button"
            className={autoAvancar ? "fila-chip is-ativo" : "fila-chip"}
            aria-pressed={autoAvancar}
            onClick={() => {
              const proximo = !autoAvancar;
              setAutoAvancar(proximo);
              try { window.localStorage.setItem(CHAVE_AUTO_AVANCAR, proximo ? "1" : "0"); } catch { /* ignore */ }
            }}
          >
            Auto-avançar p/ próximo pedido: {autoAvancar ? "Ligado" : "Desligado"}
          </button>
          {notifPermissao !== "indisponivel" ? (
            <button
              type="button"
              className={notifPermissao === "granted" ? "fila-chip is-ativo" : "fila-chip"}
              disabled={notifPermissao === "denied"}
              onClick={() => {
                if (typeof Notification !== "undefined" && Notification.permission !== "granted") {
                  void Notification.requestPermission().then((p) => setNotifPermissao(p));
                }
              }}
            >
              Notificação Windows: {notifPermissao === "granted" ? "Ativa" : notifPermissao === "denied" ? "Bloqueada" : "Ativar"}
            </button>
          ) : null}
          <button
            type="button"
            className={impressaoSilenciosa ? "fila-chip is-ativo" : "fila-chip"}
            aria-pressed={impressaoSilenciosa}
            onClick={() => {
              const proximo = !impressaoSilenciosa;
              setImpressaoSilenciosa(proximo);
              try { window.localStorage.setItem(CHAVE_IMPRESSAO_SILENCIOSA, proximo ? "1" : "0"); } catch { /* ignore */ }
            }}
          >
            Impressão silenciosa (via Ponte): {impressaoSilenciosa ? "Ligada" : "Desligada"}
          </button>
          <button type="button" className="fila-chip" onClick={() => void carregar()} disabled={carregando}>
            Atualizar agora
          </button>
          <a className="pvendas-atualizar fila-link-entregas" href="/interno/entregas">Ir para Entregas →</a>

          <div className="sep-ponte-config">
            <div className="sep-ponte-config-topo">
              <strong>Ponte DMaster PDV</strong>
              <span className={ponteStatus?.autenticado ? "sep-ponte-selo is-on" : "sep-ponte-selo"}>
                {ponteStatus?.autenticado
                  ? ponteStatus.janelaEncontrada
                    ? `Conectada · ${ponteStatus.tituloJanela ?? ponteStatus.filtroJanela}`
                    : "Conectada · Janela não aberta"
                  : "Desconectada"}
              </span>
            </div>
            <div className="sep-ponte-config-campos">
              <label className="fila-atendente-campo">
                <span>Chave da ponte</span>
                <input
                  type="text"
                  value={ponteToken}
                  onChange={(e) => {
                    const v = e.target.value;
                    setPonteToken(v);
                    try { window.localStorage.setItem(CHAVE_PONTE_TOKEN, v.trim()); } catch { /* ignore */ }
                  }}
                  placeholder="Cole a chave da janela da Ponte DMaster"
                />
              </label>
              <button
                type="button"
                className="fila-chip"
                disabled={ponteTestando}
                onClick={() => void verificarPonte(ponteToken, false)}
              >
                {ponteTestando ? "Testando…" : "Testar conexão"}
              </button>
              {ponteStatus?.autenticado ? (
                <>
                  <label className="fila-atendente-campo">
                    <span>Janela do DMaster</span>
                    {ponteJanelas.length > 0 ? (
                      <select
                        value={ponteFiltroJanela}
                        onChange={(e) => setPonteFiltroJanela(e.target.value)}
                      >
                        {!ponteJanelas.some((j) => j.titulo === ponteFiltroJanela || j.processo === ponteFiltroJanela) ? (
                          <option value={ponteFiltroJanela}>{ponteFiltroJanela}</option>
                        ) : null}
                        {ponteJanelas.map((j) => (
                          <option key={`${j.pid}-${j.handle}`} value={j.titulo}>
                            {j.titulo} ({j.processo})
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={ponteFiltroJanela}
                        onChange={(e) => setPonteFiltroJanela(e.target.value)}
                        placeholder="Ex.: DMaster"
                      />
                    )}
                  </label>
                  <label className="fila-atendente-campo">
                    <span>Quantidade no PDV</span>
                    <select
                      value={ponteModoQtd}
                      onChange={(e) => setPonteModoQtd(e.target.value as ModoQuantidadePonte)}
                    >
                      <option value="repetir">Repetir bipagem (ex.: 3× = 3 bips)</option>
                      <option value="multiplicador_x">Multiplicador com x (ex.: 3x + código)</option>
                      <option value="multiplicador_asterisco">Multiplicador com * (ex.: 3* + código)</option>
                    </select>
                  </label>
                  {ponteImpressoras.length > 0 ? (
                    <label className="fila-atendente-campo">
                      <span>Impressora térmica</span>
                      <select
                        value={ponteImpressora}
                        onChange={(e) => setPonteImpressora(e.target.value)}
                      >
                        <option value="">Padrão do Windows</option>
                        {ponteImpressoras.map((imp) => (
                          <option key={imp} value={imp}>{imp}</option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  {ponteStatus.suportaEscPosRaw ? (
                    <label className="fila-atendente-campo">
                      <span>Modo de impressão</span>
                      <select
                        value={ponteModoImpressao}
                        onChange={(e) => setPonteModoImpressao(e.target.value as ModoImpressaoPonte)}
                      >
                        <option value="escpos">ESC/POS Térmica Direta (ultra-rápida)</option>
                        <option value="html">HTML Silencioso (driver gráfico)</option>
                      </select>
                    </label>
                  ) : null}
                  <button
                    type="button"
                    className={ponteBloquearEntrada ? "fila-chip is-ativo" : "fila-chip"}
                    aria-pressed={ponteBloquearEntrada}
                    onClick={() => setPonteBloquearEntrada((v) => !v)}
                  >
                    Trava anti-esbarrão: {ponteBloquearEntrada ? "Ligada" : "Desligada"}
                  </button>
                  <button
                    type="button"
                    className="fila-chip is-ativo"
                    disabled={ponteSalvandoConfig}
                    onClick={() => void salvarConfigPonte()}
                  >
                    {ponteSalvandoConfig ? "Salvando…" : "Salvar na ponte"}
                  </button>
                </>
              ) : null}
            </div>
            {ponteAvisoConfig ? <p className="sep-ponte-aviso">{ponteAvisoConfig}</p> : null}
          </div>
        </section>
      ) : null}

      {erro ? <p className="pvendas-erro" role="alert">{erro}</p> : null}
      {erroOperacao ? <p className="pvendas-erro" role="alert">{erroOperacao}</p> : null}
      <span className="pvendas-sr" role="status">{copiadoChave ? "Copiado para a área de transferência" : ""}</span>

      {linkInvalido ? (
        <p className="pvendas-vazio" role="status">Link de pedido inválido.</p>
      ) : carregando ? (
        <p className="pvendas-vazio">Carregando pedidos…</p>
      ) : loteAberto && !noHistorico ? (
        <section className="sep-lote-painel" aria-label="Lista de prateleira agrupada">
          <div className="sep-lote-topo">
            <div>
              <h2>Lista de prateleira (agrupada por setor)</h2>
              <p className="sep-detalhe-sub">
                {totalUnidadesPrateleira} unidade{totalUnidadesPrateleira === 1 ? "" : "s"} de {itensPrateleira.length} produto{itensPrateleira.length === 1 ? "" : "s"} para {filaASeparar.length} pedido{filaASeparar.length === 1 ? "" : "s"} pendente{filaASeparar.length === 1 ? "" : "s"}. Marque o que pegou e clique em Dar baixa.
              </p>
            </div>
            <div className="sep-lote-acoes">
              {totalPegosLote > 0 ? (
                <button
                  type="button"
                  className="sep-lote-baixa-btn"
                  disabled={dandoBaixaLote}
                  onClick={() => void darBaixaLote()}
                >
                  {dandoBaixaLote ? "Dando baixa…" : `Dar baixa nos pegos (${totalPegosLote})`}
                </button>
              ) : null}
              <button
                type="button"
                className="sep-btn-secundario"
                onClick={() => {
                  const secoes = prateleiraPorSetor.map((grupo) => {
                    const linhas = grupo.itens.map((it) => {
                      const peds = it.pedidos.map((p) => `#${p.codigo} (${p.quantidade}x)`).join(", ");
                      return `<li><strong>${it.quantidadeTotal}×</strong> ${escaparHtml(it.nome)}${it.ean ? `<div>EAN: ${escaparHtml(it.ean)}</div>` : ""}<div style="font-size:10px">${escaparHtml(peds)}</div></li>`;
                    }).join("");
                    return `<h2>${escaparHtml(grupo.setor)}</h2><ul>${linhas}</ul>`;
                  }).join("");
                  imprimirHtmlEtiqueta(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"/><title>Lista de prateleira</title><style>@page{size:80mm auto;margin:4mm}body{font-family:Arial,sans-serif;font-size:12px;max-width:74mm;margin:0 auto;color:#000}h1{font-size:14px;margin:0 0 6px;border-bottom:2px solid #000;padding-bottom:4px}h2{font-size:12px;margin:10px 0 4px;padding:2px 4px;background:#000;color:#fff}ul{list-style:none;padding:0;margin:0}li{padding:5px 0;border-bottom:1px dashed #000}</style></head><body><h1>LISTA DE PRATELEIRA (${filaASeparar.length} pedidos)</h1>${secoes}</body></html>`);
                }}
              >
                Imprimir lista
              </button>
              <button type="button" className="sep-btn-secundario" onClick={() => setLoteAberto(false)}>
                ← Voltar para pedidos
              </button>
            </div>
          </div>

          {avisoLote ? <p className="pvenda-scanner-ok" role="status">{avisoLote}</p> : null}

          {prateleiraPorSetor.length === 0 ? (
            <div className="pvendas-vazio">
              <strong>Nenhum item pendente para buscar na prateleira.</strong>
            </div>
          ) : (
            <div className="sep-lote-setores">
              {prateleiraPorSetor.map((grupo) => (
                <section key={grupo.setor} className="sep-lote-setor">
                  <h3 className="sep-lote-setor-titulo">
                    {grupo.setor} <span>({grupo.itens.length})</span>
                  </h3>
                  <ul className="sep-itens-lista">
                    {grupo.itens.map((item) => {
                      const pego = Boolean(lotePegos[item.chave]);
                      return (
                        <li key={item.chave} className={pego ? "sep-item is-separado" : "sep-item"}>
                          <button
                            type="button"
                            className="sep-item-botao"
                            aria-pressed={pego}
                            onClick={() => setLotePegos((atual) => ({ ...atual, [item.chave]: !pego }))}
                          >
                            <span className="sep-check-icone" aria-hidden="true">{pego ? "✓" : ""}</span>
                            {item.foto ? (
                              <img
                                className="sep-item-foto sep-foto-clicavel"
                                src={item.foto}
                                alt=""
                                width={48}
                                height={48}
                                loading="lazy"
                                title="Clique para ampliar a foto"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFotoAmpliada({ src: item.foto!, nome: item.nome, ean: item.ean, quantidade: item.quantidadeTotal });
                                }}
                              />
                            ) : (
                              <span className="sep-item-sem-foto" aria-hidden="true">Foto</span>
                            )}
                            <span className={item.quantidadeTotal > 1 ? "sep-item-qtd sep-item-qtd-multi" : "sep-item-qtd"}>
                              {item.quantidadeTotal}×
                            </span>
                            <span className="sep-item-nome">{item.nome}</span>
                          </button>
                          <div className="sep-item-extras">
                            {item.ean ? <span className="sep-ean-texto">Código de barras: <strong>{item.ean}</strong></span> : null}
                            <span className="sep-lote-pedidos">
                              {item.pedidos.map((p) => (
                                <button
                                  key={`${p.id}-${p.indice}`}
                                  type="button"
                                  className="sep-lote-pedido-chip"
                                  onClick={() => {
                                    setLoteAberto(false);
                                    setAba("a_separar");
                                    setSelecionadoId(p.id);
                                    setMobileDetalheAberto(true);
                                  }}
                                >
                                  #{p.codigo} ({p.quantidade}×)
                                </button>
                              ))}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </section>
      ) : (
        <div className={mobileDetalheAberto ? "sep-shell is-detalhe-mobile" : "sep-shell"}>
          <aside className="sep-fila-col" aria-label="Fila de pedidos">
            <label className="sep-busca-campo">
              <span className="pvendas-sr">Buscar por nome do cliente, código ou produto</span>
              <input
                ref={buscaRef}
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar cliente, código ou produto"
              />
            </label>

            {lista.length === 0 ? (
              <div className="pvendas-vazio">
                <strong>
                  {busca.trim()
                    ? "Nenhum pedido encontrado."
                    : aba === "concluidos"
                    ? "Nenhum pedido concluído ainda."
                    : aba === "cancelados"
                    ? "Nenhum pedido cancelado."
                    : "Nenhum pedido aberto na fila."}
                </strong>
                <span>Novos pedidos aparecem automaticamente.</span>
              </div>
            ) : (
              <ul className="sep-fila-lista">
                {lista.map((p) => {
                  const sla = classificarSla(p.criadoEm, agoraMs);
                  const separados = p.itens.filter((_, i) => {
                    const est = p.logistica.itens[i]?.estado;
                    return est === "separado" || est === "substituido";
                  }).length;
                  const ativo = pedidoFoco?.id === p.id;
                  return (
                    <li key={p.id} id={`fila-pedido-${p.id}`}>
                      <button
                        type="button"
                        className={ativo ? "fila-item-compacto is-selecionado" : "fila-item-compacto"}
                        aria-current={ativo ? "true" : undefined}
                        onClick={() => {
                          setSelecionadoId(p.id);
                          setScannerStatus(null);
                          setMobileDetalheAberto(true);
                        }}
                      >
                        <span className="fila-item-linha1">
                          <strong>#{p.codigo}</strong>
                          <span className={p.modo === "casa" ? "sep-mini-modo sep-mini-entrega" : "sep-mini-modo"}>
                            {p.modo === "casa" ? "Entrega" : "Retirada"}
                          </span>
                          {!noHistorico ? (
                            <span className={`pvenda-sla pvenda-sla-${sla.nivel}`}>há {tempoSlaLegivel(sla.minutos)}</span>
                          ) : null}
                        </span>
                        <span className="fila-item-linha2">
                          <span>{p.cliente?.nome || UNIDADE[p.unidade] || p.unidade}</span>
                          <span>{separados}/{p.itens.length}</span>
                        </span>
                        {!noHistorico && (ETAPAS_PRONTAS.has(p.logistica.etapa) || p.logistica.etapa === "aguardando_cliente" || ponteLancados[p.id] || p.alertasFarmacia?.receita || p.alertasFarmacia?.geladeira) ? (
                          <span className="sep-fila-tags">
                            {ETAPAS_PRONTAS.has(p.logistica.etapa) ? <span className="sep-tag-status sep-tag-pronto">Pronto ✓</span> : null}
                            {p.logistica.etapa === "aguardando_cliente" ? <span className="sep-tag-status sep-tag-aguardando">Aguardando</span> : null}
                            {ponteLancados[p.id] ? <span className="sep-tag-status sep-tag-pdv">PDV ✓</span> : null}
                            {p.alertasFarmacia?.receita ? <span className="sep-fila-alertas">Receita</span> : null}
                            {p.alertasFarmacia?.geladeira ? <span className="sep-fila-alertas">Geladeira</span> : null}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {!noHistorico ? (
              <p className="sep-atalhos-dica" aria-hidden="true">
                Atalhos: <kbd>F2</kbd> Novo · <kbd>F4</kbd> DMaster · <kbd>F8</kbd> Concluir · <kbd>↑↓</kbd> Fila
              </p>
            ) : null}
          </aside>

          <main className="sep-foco-col" aria-label="Pedido selecionado">
            {pedidoFoco ? (
              renderDetalhe(pedidoFoco)
            ) : (
              <div className="pvendas-vazio">
                <strong>Nenhum pedido selecionado.</strong>
                <span>Escolha um pedido na fila à esquerda para começar.</span>
              </div>
            )}
          </main>
        </div>
      )}

      {pedidoCancelando ? (
        <div className="pvenda-modal-fundo" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmandoCancelarId(null); }}>
          <div
            className="pvenda-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="pvenda-modal-titulo"
            aria-describedby="pvenda-modal-texto"
            onKeyDown={(event) => { if (event.key === "Escape") setConfirmandoCancelarId(null); }}
          >
            <h2 id="pvenda-modal-titulo">Cancelar o pedido #{pedidoCancelando.codigo}?</h2>
            <p id="pvenda-modal-texto">O pedido sai da fila e vai para o Histórico (Cancelados).</p>
            <div className="pvenda-confirmar-acoes">
              <button type="button" className="pvenda-confirmar-nao" autoFocus onClick={() => setConfirmandoCancelarId(null)}>Não, voltar</button>
              <button
                type="button"
                className="pvenda-confirmar-sim"
                disabled={concluindoId === pedidoCancelando.id}
                onClick={() => { const pedido = pedidoCancelando; setConfirmandoCancelarId(null); void encerrar(pedido, "cancelada"); }}
              >Sim, cancelar</button>
            </div>
          </div>
        </div>
      ) : null}

      {pedidoConcluindoConfirm ? (
        <div className="pvenda-modal-fundo" onMouseDown={(event) => { if (event.target === event.currentTarget) setConfirmandoConcluirId(null); }}>
          <div
            className="pvenda-modal"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="pvenda-concluir-titulo"
            aria-describedby="pvenda-concluir-texto"
            onKeyDown={(event) => { if (event.key === "Escape") setConfirmandoConcluirId(null); }}
          >
            <h2 id="pvenda-concluir-titulo">Finalizar pedido #{pedidoConcluindoConfirm.codigo} sem marcar todos os itens?</h2>
            <p id="pvenda-concluir-texto">Ainda há itens não riscados como separados. Ao finalizar, os dados de entrega do cliente são apagados.</p>
            <div className="pvenda-confirmar-acoes">
              <button type="button" className="pvenda-confirmar-nao" autoFocus onClick={() => setConfirmandoConcluirId(null)}>Não, voltar</button>
              <button
                type="button"
                className="pvenda-confirmar-sim"
                disabled={concluindoId === pedidoConcluindoConfirm.id}
                onClick={() => { const pedido = pedidoConcluindoConfirm; setConfirmandoConcluirId(null); void encerrar(pedido, "concluida"); }}
              >Sim, finalizar</button>
            </div>
          </div>
        </div>
      ) : null}
      {fotoAmpliada ? (
        <div className="pvenda-modal-fundo" onMouseDown={(event) => { if (event.target === event.currentTarget) setFotoAmpliada(null); }}>
          <div
            className="pvenda-modal sep-foto-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sep-foto-modal-titulo"
            onKeyDown={(event) => { if (event.key === "Escape") setFotoAmpliada(null); }}
          >
            <img className="sep-foto-modal-img" src={fotoAmpliada.src} alt={fotoAmpliada.nome} />
            <h2 id="sep-foto-modal-titulo">{fotoAmpliada.quantidade ? `${fotoAmpliada.quantidade}× ` : ""}{fotoAmpliada.nome}</h2>
            {fotoAmpliada.ean ? <p>Código de barras: <strong>{fotoAmpliada.ean}</strong></p> : null}
            <div className="pvenda-confirmar-acoes">
              <button type="button" className="pvenda-confirmar-nao" autoFocus onClick={() => setFotoAmpliada(null)}>Fechar</button>
            </div>
          </div>
        </div>
      ) : null}
      {motoboyAberto ? (
        <div className="pvenda-modal-fundo" onMouseDown={(event) => { if (event.target === event.currentTarget && !despachandoMotoboy) setMotoboyAberto(false); }}>
          <div
            className="pvenda-modal sep-motoboy-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sep-motoboy-titulo"
            onKeyDown={(event) => { if (event.key === "Escape" && !despachandoMotoboy) setMotoboyAberto(false); }}
          >
            <div className="sep-novo-topo">
              <div>
                <h2 id="sep-motoboy-titulo">Saída do motoboy ({resumoMotoboy.quantidade} sacola{resumoMotoboy.quantidade === 1 ? "" : "s"})</h2>
                <p className="sep-detalhe-sub">Confira troco, maquininha e receitas antes de liberar o lote.</p>
              </div>
              <button type="button" className="sep-novo-fechar" onClick={() => setMotoboyAberto(false)} disabled={despachandoMotoboy} aria-label="Fechar">✕</button>
            </div>

            <div className="sep-motoboy-resumo">
              <div className="sep-motoboy-kpi">
                <span>Troco total</span>
                <strong className={resumoMotoboy.trocoTotalCentavos > 0 ? "is-alerta" : ""}>{dinheiro(resumoMotoboy.trocoTotalCentavos)}</strong>
              </div>
              <div className="sep-motoboy-kpi">
                <span>Maquininha</span>
                <strong className={resumoMotoboy.precisaMaquininha ? "is-alerta" : ""}>{resumoMotoboy.precisaMaquininha ? "SIM — LEVAR" : "Não precisa"}</strong>
              </div>
              <div className="sep-motoboy-kpi">
                <span>Receitas a reter</span>
                <strong className={resumoMotoboy.codigosReceita.length > 0 ? "is-perigo" : ""}>
                  {resumoMotoboy.codigosReceita.length > 0 ? `#${resumoMotoboy.codigosReceita.join(", #")}` : "Nenhuma"}
                </strong>
              </div>
            </div>

            {prontosEntrega.length === 0 ? (
              <p className="pvendas-vazio">Nenhuma entrega marcada como Pronta no momento.</p>
            ) : (
              <ul className="sep-motoboy-lista">
                {prontosEntrega.map((p) => {
                  const marcado = motoboySelecionados[p.id] !== false;
                  const resumoItem = resumirLoteMotoboy([p]).itens[0];
                  return (
                    <li key={p.id}>
                      <label className={marcado ? "sep-motoboy-item is-marcado" : "sep-motoboy-item"}>
                        <input
                          type="checkbox"
                          checked={marcado}
                          onChange={(e) => setMotoboySelecionados((atual) => ({ ...atual, [p.id]: e.target.checked }))}
                        />
                        <div className="sep-motoboy-item-info">
                          <strong>#{p.codigo} · {resumoItem.clienteNome}</strong>
                          <span>{resumoItem.endereco}</span>
                          <span className="sep-motoboy-item-pag">
                            {resumoItem.pagamentoResumo}
                            {resumoItem.receita ? " · RETER RECEITA" : ""}
                            {resumoItem.geladeira ? " · GELADEIRA" : ""}
                          </span>
                        </div>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="sep-motoboy-acoes">
              <button
                type="button"
                className="sep-btn-principal"
                disabled={despachandoMotoboy || resumoMotoboy.quantidade === 0}
                onClick={() => void despacharLoteMotoboy(true)}
              >
                {despachandoMotoboy ? "Concluindo lote…" : `Imprimir romaneio + Concluir (${resumoMotoboy.quantidade})`}
              </button>
              <button
                type="button"
                className="sep-btn-secundario"
                disabled={despachandoMotoboy || resumoMotoboy.quantidade === 0}
                onClick={() => imprimirRomaneioMotoboy()}
              >
                Só imprimir romaneio
              </button>
              <button
                type="button"
                className="sep-btn-secundario"
                disabled={despachandoMotoboy}
                onClick={() => setMotoboyAberto(false)}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ModalNovoPedido
        aberto={novoPedidoAberto}
        pedidoEditando={pedidoEditando}
        textoInicialWhatsapp={textoInicialWhatsapp}
        aoFechar={() => {
          setNovoPedidoAberto(false);
          setPedidoEditando(null);
          setTextoInicialWhatsapp(null);
        }}
        aoCriar={(novoId) => {
          pedidoRecemCriadoRef.current = novoId;
          setNovoPedidoAberto(false);
          setPedidoEditando(null);
          setTextoInicialWhatsapp(null);
          setLoteAberto(false);
          setBusca("");
          setAba("a_separar");
          setMobileDetalheAberto(true);
          if (somAtivo) tocarAlertaSonoro("ok");
          void carregar();
        }}
      />
    </div>
  );
}
