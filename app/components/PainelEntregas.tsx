"use client";
import "./entregas-direcao.css";

import { useCallback, useEffect, useState } from "react";
import { consultarCep, formatarCep, formatarTaxaCentavos, soDigitosCep, type OverrideTaxaBairro } from "../area-entrega";
import PainelMotoboyProprio from "./PainelMotoboyProprio";
import "./entregas.css";

type Provedor = "lalamove" | "uber" | "motoboysbh";
type Escolha = Provedor | "ambos";
type Entregador = { id: string; nome: string | null; telefone: string | null; placa: string | null; veiculo?: string | null };
type Entrega = {
  id: string;
  provedor?: Provedor;
  preVendaId: string | null;
  codigo: string | null;
  endereco: string;
  complemento: string | null;
  encontrado: string | null;
  lat: number;
  lng: number;
  precoTotal: string | null;
  moeda: string | null;
  distanciaM: number | null;
  prazoMin?: number | null;
  trajetoMin?: number | null;
  previsaoEntrega?: string | null;
  cotacaoExpiraEm: string | null;
  clienteNome: string | null;
  clienteTelefone: string | null;
  orderId: string | null;
  status: string;
  entregador: Entregador | null;
  shareLink: string | null;
  sandbox: boolean;
  taxaClienteCentavos?: number | null;
  ocorrencia?: string | null;
  ocorrenciaNota?: string | null;
  criadoEm: string;
  atualizadoEm: string;
};
type TaxaBairro = OverrideTaxaBairro & { taxaPadraoCentavos: number };
type InfoProvedor = { configurado: boolean; sandbox: boolean; chamadaManual?: boolean };
type Estado = {
  provedores: Record<Provedor, InfoProvedor>;
  coleta: { nome: string; endereco: string } | null;
  entregas: Entrega[];
  preVenda: { id: string; codigo: string; modo: string } | null;
  taxasBairro?: TaxaBairro[];
};

// Situações da Lalamove em MAIÚSCULAS e do Uber Direct em minúsculas: não se misturam.
const STATUS: Record<string, string> = {
  cotada: "Cotada",
  ASSIGNING_DRIVER: "Procurando entregador",
  ON_GOING: "Entregador a caminho da loja",
  PICKED_UP: "Saiu para entrega",
  COMPLETED: "Entregue",
  CANCELED: "Cancelada",
  REJECTED: "Recusada pelos entregadores",
  EXPIRED: "Expirou sem entregador",
  pending: "Procurando entregador",
  pickup: "Entregador a caminho da loja",
  pickup_complete: "Saiu para entrega",
  dropoff: "A caminho do cliente",
  delivered: "Entregue",
  canceled: "Cancelada",
  returned: "Devolvida à loja",
};
const PODE_CANCELAR = new Set(["ASSIGNING_DRIVER", "ON_GOING", "pending", "pickup"]);
const ENCERRADA = new Set(["COMPLETED", "CANCELED", "REJECTED", "EXPIRED", "delivered", "canceled", "returned"]);
const PROVEDORES: Provedor[] = ["lalamove", "uber", "motoboysbh"];
const NOME: Record<Provedor, string> = { lalamove: "Lalamove", uber: "Uber Direct", motoboysbh: "Motoboys BH" };
const CURTO: Record<Provedor, string> = { lalamove: "Lalamove", uber: "Uber", motoboysbh: "Motoboys BH" };
const DA: Record<Provedor, string> = { lalamove: "da Lalamove", uber: "do Uber Direct", motoboysbh: "da Motoboys BH" };
const NAO_CONFIGURADA: Record<Provedor, string> = {
  lalamove: "Integração Lalamove não configurada",
  uber: "Integração Uber Direct não configurada",
  motoboysbh: "Integração Motoboys BH não configurada",
};
const DESLIGADA: Record<Provedor, string> = {
  lalamove: "Os botões da Lalamove ficam desligados até a chave da Lalamove ser cadastrada no servidor.",
  uber: "O Uber fica desligado até as credenciais do Uber Direct serem cadastradas no servidor.",
  motoboysbh: "A Motoboys BH fica desligada até o token e o código de cliente da API serem cadastrados no servidor.",
};
const OCORRENCIA_ROTULO: Record<string, string> = {
  "": "Sem ocorrência",
  cliente_ausente: "Cliente ausente",
  endereco_incompleto: "Endereço incompleto",
  recusa: "Recusa na entrega",
  item_faltante: "Item faltante",
  outro: "Outro motivo",
};
const SELO_TESTE: Record<Provedor, string> = { lalamove: "LALAMOVE: MODO TESTE (sandbox)", uber: "UBER: MODO TESTE", motoboysbh: "MOTOBOYS BH: MODO TESTE" };
const SELO_PRODUCAO: Record<Provedor, string> = { lalamove: "LALAMOVE: PRODUÇÃO", uber: "UBER DIRECT: PRODUÇÃO", motoboysbh: "MOTOBOYS BH: COTAÇÃO REAL" };
/** Painel da Motoboys BH: enquanto a API só cota, a equipe pede o motoboy lá. */
const MOTOBOYSBH_PAINEL = "https://motoboysbh.com.br/";
const SEM_PROVEDOR: InfoProvedor = { configurado: false, sandbox: false };
const provedorDe = (e: Entrega): Provedor => (e.provedor === "uber" || e.provedor === "motoboysbh" ? e.provedor : "lalamove");

function preco(total: string | null, moeda: string | null) {
  if (!total) return "—";
  const valor = Number(total);
  if (!Number.isFinite(valor)) return `${total} ${moeda ?? ""}`.trim();
  try {
    return valor.toLocaleString("pt-BR", { style: "currency", currency: moeda || "BRL" });
  } catch {
    return `${total} ${moeda ?? ""}`.trim();
  }
}
const hora = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("pt-BR", { timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(iso)) : "—";
const dataHora = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date(iso));
const prazo = (e: Entrega, rotulo: Provedor) =>
  rotulo === "motoboysbh"
    ? e.trajetoMin
      ? `Trajeto de cerca de ${e.trajetoMin} min, sem contar a espera por um motoboy.`
      : "A Motoboys BH não informa o prazo na cotação."
    : e.prazoMin
    ? `Cerca de ${e.prazoMin} min${e.previsaoEntrega ? ` (entrega prevista às ${hora(e.previsaoEntrega)})` : ""}`
    : `A ${NOME[rotulo]} não informa na cotação. O andamento aparece depois que um entregador aceitar.`;
const km = (m: number | null) => (m == null ? "—" : `${(m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km`);
const mapa = (lat: number, lng: number) => `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;

async function enviar(corpo: Record<string, unknown>) {
  const resposta = await fetch("/api/interno/entregas", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(corpo),
  });
  if (resposta.redirected || (resposta.headers.get("content-type") ?? "").includes("text/html")) {
    window.location.assign(`/interno/entrar?next=${encodeURIComponent("/interno/entregas")}`);
    throw new Error("Sessão expirada. Entre de novo.");
  }
  const dados = (await resposta.json().catch(() => ({}))) as Resposta;
  if (!resposta.ok || !dados.ok || !dados.entrega) throw new Error(dados.mensagem || "Não foi possível concluir agora. Tente de novo.");
  return dados as Resposta & { entrega: Entrega };
}
type Resposta = { ok?: boolean; mensagem?: string; entrega?: Entrega; cotacoes?: Entrega[]; falhas?: Array<{ provedor: Provedor; mensagem: string }> };


function listaBairros(nomes: string[]) {
  if (nomes.length === 1) return nomes[0];
  if (nomes.length === 2) return `${nomes[0]} ou ${nomes[1]}`;
  return `${nomes.slice(0, -1).join(", ")} ou ${nomes.at(-1)}`;
}

function AreaCep({
  area,
  bairroConfirmado,
  onEscolher,
}: {
  area: ReturnType<typeof consultarCep>;
  bairroConfirmado: string;
  onEscolher: (bairro: string) => void;
}) {
  if (area.status === "vazio") {
    return <p id="ent-area-cep" className="entregas-dica">Informe o CEP completo para conferir se o endereço está na área de entrega.</p>;
  }
  if (area.status === "incompleto") {
    return <p id="ent-area-cep" className="entregas-dica">Digite os 8 dígitos do CEP. Pode colar com hífen, com espaço ou só os números.</p>;
  }
  if (area.status === "fora") {
    return <p id="ent-area-cep" className="entregas-area entregas-area-fora" role="alert">Fora da área. Este CEP não está na área de entrega da loja.</p>;
  }
  if (area.status === "confirmar") {
    return (
      <p id="ent-area-cep" className="entregas-area entregas-area-confirmar" role="alert">
        Fora da área — confirmar. Este CEP é do {area.local}, que não está na lista oficial de entrega. Confirme o endereço com o cliente.
      </p>
    );
  }
  if (area.status === "ambigua") {
    return (
      <div id="ent-area-cep" className="entregas-area entregas-area-ambigua" role="group" aria-label="Confirme o bairro deste CEP">
        <p>Este CEP é compartilhado por General Carneiro e Ipê Amarelo. Confirme o bairro para aplicar a taxa certa da loja.</p>
        <div className="entregas-area-bairros">
          {area.bairros.map((bairro) => (
            <label key={bairro}>
              <input type="radio" name="bairro-cep" value={bairro} checked={bairroConfirmado === bairro} onChange={() => onEscolher(bairro)} />
              <span>{bairro} · {formatarTaxaCentavos(area.taxasCentavos[bairro])}</span>
            </label>
          ))}
        </div>
      </div>
    );
  }
  return (
    <p id="ent-area-cep" className="entregas-area entregas-area-ok" role="status">
      Área de entrega: {listaBairros(area.bairros)} · taxa da loja {formatarTaxaCentavos(area.taxaCentavos)}.
    </p>
  );
}

export default function PainelEntregas() {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [erroCarga, setErroCarga] = useState("");
  const [endereco, setEndereco] = useState("");
  const [cep, setCep] = useState("");
  const [bairroConfirmado, setBairroConfirmado] = useState("");
  const [complemento, setComplemento] = useState("");
  const [lat, setLat] = useState("");
  const [lng, setLng] = useState("");
  const [escolha, setEscolha] = useState<Escolha | null>(null);
  const [cotacoes, setCotacoes] = useState<Entrega[]>([]);
  const [falhasCotacao, setFalhasCotacao] = useState<Array<{ provedor: Provedor; mensagem: string }>>([]);
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [agora, setAgora] = useState(0);
  const [ocorrenciasEdit, setOcorrenciasEdit] = useState<Record<string, { tipo: string; nota: string }>>({});
  const [taxasEdit, setTaxasEdit] = useState<Record<string, { ativo: boolean; valorReais: string }>>({});
  const [abaEntregas, setAbaEntregas] = useState<"apps" | "motoboy">("apps");

  const carregar = useCallback(async () => {
    try {
      const pv = new URLSearchParams(window.location.search).get("pv");
      const resposta = await fetch(`/api/interno/entregas${pv ? `?pv=${encodeURIComponent(pv)}` : ""}`, { cache: "no-store" });
      if (resposta.redirected || (resposta.headers.get("content-type") ?? "").includes("text/html")) {
        window.location.assign(`/interno/entrar?next=${encodeURIComponent("/interno/entregas")}`);
        return;
      }
      const dados = (await resposta.json()) as Partial<Estado> & { ok?: boolean; erro?: string; configurado?: boolean; sandbox?: boolean };
      const provedores = {
        lalamove: dados.provedores?.lalamove ?? { configurado: Boolean(dados.configurado), sandbox: Boolean(dados.sandbox) },
        uber: dados.provedores?.uber ?? SEM_PROVEDOR,
        motoboysbh: dados.provedores?.motoboysbh ?? SEM_PROVEDOR,
      };
      setEstado({ provedores, coleta: dados.coleta ?? null, entregas: dados.entregas ?? [], preVenda: dados.preVenda ?? null, taxasBairro: dados.taxasBairro ?? [] });
      if (Array.isArray(dados.taxasBairro)) {
        const mapa: Record<string, { ativo: boolean; valorReais: string }> = {};
        for (const t of dados.taxasBairro) {
          mapa[t.bairro] = { ativo: t.ativo, valorReais: (t.taxaCentavos / 100).toFixed(2).replace(".", ",") };
        }
        setTaxasEdit(mapa);
      }
      setErroCarga(dados.ok ? "" : dados.erro === "sem_banco" ? "O banco não está disponível agora. A lista de entregas não carregou." : "Não foi possível carregar as entregas.");
    } catch {
      setErroCarga("Não foi possível carregar agora. Confira a conexão e tente de novo.");
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void carregar(), 0);
    return () => window.clearTimeout(t);
  }, [carregar]);

  // Relógio para avisar quando a cotação vence (Lalamove e Uber dão alguns minutos de validade).
  useEffect(() => {
    const tique = () => setAgora(Date.now());
    const t = window.setTimeout(tique, 0);
    const i = window.setInterval(tique, 15_000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(i);
    };
  }, [cotacoes]);

  const info = (p: Provedor) => estado?.provedores[p] ?? SEM_PROVEDOR;
  const ligados = PROVEDORES.filter((p) => info(p).configurado);
  const algumConfigurado = ligados.length > 0;
  // "ambos" (nome antigo) = comparar todas as integrações ligadas; só faz sentido com duas ou mais.
  const ambosConfigurados = ligados.length > 1;
  // Padrão: comparar quando há mais de uma ligada; senão, a que estiver ligada.
  const padrao: Escolha = ambosConfigurados ? "ambos" : ligados[0] ?? "lalamove";
  const escolhaAtual: Escolha = escolha && (escolha === "ambos" ? ambosConfigurados : info(escolha).configurado) ? escolha : padrao;
  const podeCotar = escolhaAtual === "ambos" ? ambosConfigurados : info(escolhaAtual).configurado;
  const area = consultarCep(cep, estado?.taxasBairro);
  const cepLiberado =
    area.status === "atendida" || (area.status === "ambigua" && area.bairros.includes(bairroConfirmado));
  const preVenda = estado?.preVenda ?? null;
  const cotacao = cotacoes.find((c) => c.id === escolhida) ?? null;
  const limparCotacao = () => {
    setCotacoes([]);
    setFalhasCotacao([]);
    setEscolhida(null);
  };

  async function executar(chave: string, acao: () => Promise<void>) {
    setOcupado(chave);
    setErro("");
    setAviso("");
    try {
      await acao();
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : "Não foi possível concluir agora.");
    } finally {
      setOcupado(null);
    }
  }

  const cotar = () =>
    executar("cotar", async () => {
      limparCotacao();
      const dados = await enviar({ acao: "cotar", provedor: escolhaAtual, endereco, cep: soDigitosCep(cep), bairroConfirmado: bairroConfirmado || undefined, complemento, lat: lat.trim(), lng: lng.trim(), preVendaId: preVenda?.id, codigo: preVenda?.codigo });
      const lista = dados.cotacoes?.length ? dados.cotacoes : [dados.entrega];
      setCotacoes(lista);
      setFalhasCotacao(dados.falhas ?? []);
      // Deixa marcada a mais barata; o atendente pode trocar antes de chamar.
      const valor = (c: Entrega) => (c.precoTotal && Number.isFinite(Number(c.precoTotal)) ? Number(c.precoTotal) : Infinity);
      setEscolhida([...lista].sort((a, b) => valor(a) - valor(b))[0].id);
    });

  const chamar = () =>
    executar("chamar", async () => {
      if (!cotacao) return;
      if (!cotacao.sandbox) {
        const provedor = provedorDe(cotacao);
        const confirmado = window.confirm(`Chamar ${NOME[provedor]} para uma entrega REAL?\n\nEndereço: ${cotacao.endereco}${cotacao.complemento ? ` · ${cotacao.complemento}` : ""}\nValor cotado: ${preco(cotacao.precoTotal, cotacao.moeda)}\n\nO serviço pode iniciar a cobrança do frete.`);
        if (!confirmado) return;
      }
      const { entrega } = await enviar({ acao: "chamar", id: cotacao.id, nome, telefone });
      limparCotacao();
      setEndereco("");
      setCep("");
      setBairroConfirmado("");
      setComplemento("");
      setLat("");
      setLng("");
      setNome("");
      setTelefone("");
      setAviso(`Entregador chamado. Pedido ${CURTO[provedorDe(entrega)]} ${entrega.orderId}.`);
      setEstado((e) => (e ? { ...e, entregas: [entrega, ...e.entregas.filter((x) => x.id !== entrega.id)] } : e));
    });

  const agir = (entrega: Entrega, acao: "atualizar" | "cancelar") =>
    executar(`${acao}-${entrega.id}`, async () => {
      const nomeProvedor = provedorDe(entrega) === "uber" ? "no Uber" : provedorDe(entrega) === "motoboysbh" ? "na Motoboys BH" : "na Lalamove";
      if (acao === "cancelar" && !window.confirm(`Cancelar esta entrega ${nomeProvedor}?`)) return;
      const { entrega: nova } = await enviar({ acao, id: entrega.id });
      setEstado((e) => (e ? { ...e, entregas: e.entregas.map((x) => (x.id === nova.id ? nova : x)) } : e));
      setAviso(acao === "cancelar" ? `Entrega cancelada ${nomeProvedor}.` : `Status atualizado: ${STATUS[nova.status] || nova.status}.`);
    });

  const vencida = (c: Entrega) => (agora > 0 && c.cotacaoExpiraEm ? Date.parse(c.cotacaoExpiraEm) < agora : false);
  const expirada = cotacao ? vencida(cotacao) : false;
  const testes = PROVEDORES.filter((p) => info(p).configurado && info(p).sandbox);
  const producao = PROVEDORES.filter((p) => info(p).configurado && !info(p).sandbox);
  const manual = cotacao ? provedorDe(cotacao) === "motoboysbh" || Boolean(info(provedorDe(cotacao)).chamadaManual) : false;

  const entregasComparaveis = (estado?.entregas ?? []).filter(
    (e) => typeof e.taxaClienteCentavos === "number" && e.precoTotal && Number.isFinite(Number(e.precoTotal)),
  );
  const totalCobradoCentavos = entregasComparaveis.reduce((s, e) => s + (e.taxaClienteCentavos ?? 0), 0);
  const totalPagoCentavos = entregasComparaveis.reduce((s, e) => s + Math.round(Number(e.precoTotal) * 100), 0);
  const diferencaFreteCentavos = totalCobradoCentavos - totalPagoCentavos;

  const salvarOcorrencia = (ent: Entrega) =>
    executar(`ocorrencia-${ent.id}`, async () => {
      const atual = ocorrenciasEdit[ent.id] ?? { tipo: ent.ocorrencia ?? "", nota: ent.ocorrenciaNota ?? "" };
      const dados = await enviar({ acao: "registrar_ocorrencia", id: ent.id, ocorrencia: atual.tipo, nota: atual.nota });
      setEstado((e) => (e ? { ...e, entregas: e.entregas.map((x) => (x.id === ent.id ? dados.entrega : x)) } : e));
      setAviso(atual.tipo ? "Ocorrência registrada." : "Ocorrência removida.");
    });

  const salvarTaxaBairro = (bairro: string) =>
    executar(`taxa-${bairro}`, async () => {
      const ed = taxasEdit[bairro];
      if (!ed) return;
      const num = Number(ed.valorReais.replace(",", "."));
      if (!Number.isFinite(num) || num < 0) throw new Error("Informe um valor de taxa válido em reais.");
      const taxaCentavos = Math.round(num * 100);
      const dados = (await enviar({ acao: "salvar_taxa_bairro", bairro, ativo: ed.ativo, taxaCentavos })) as {
        taxasBairro?: TaxaBairro[];
      };
      if (Array.isArray(dados.taxasBairro)) {
        setEstado((e) => (e ? { ...e, taxasBairro: dados.taxasBairro } : e));
      }
      setAviso(`Taxa de ${bairro} atualizada.`);
    });

  return (
    <div className="entregas-pagina">
      <header className="entregas-cabeca">
        <div>
          <p className="entregas-eyebrow">Entregas · Lalamove, Uber Direct e Motoboys BH</p>
          <h1>Chamar entregador</h1>
          <p className="entregas-lead">Cote lado a lado e chame um entregador da Lalamove (LalaGo), do Uber Direct ou da Motoboys BH saindo da loja {estado?.coleta?.endereco ?? "Rua Inglaterra, 162, Nações Unidas"}.</p>
          <p className="entregas-atalho-fila"><a href="/interno/vendas?aba=separacao">← Ver fila de separação e expedição</a></p>
        </div>
        {testes.length || producao.length ? (
          <span className="entregas-selos">
            {testes.map((p) => (
              <span key={p} className="entregas-teste" role="status">{SELO_TESTE[p]}</span>
            ))}
            {producao.map((p) => (
              <span key={p} className="entregas-producao" role="status">{SELO_PRODUCAO[p]}</span>
            ))}
          </span>
        ) : null}
      </header>

      {producao.length ? <p className="entregas-nota entregas-nota-producao" role="status">{producao.some((p) => p !== "motoboysbh") ? "Integração em produção ativa: ao confirmar a chamada, o entregador será acionado e o frete poderá ser cobrado." : "Cotação real ativa para Motoboys BH; a solicitação do entregador continua sendo concluída no painel do parceiro."}{producao.includes("motoboysbh") ? " A API da Motoboys BH não chama o entregador." : ""}</p> : null}

      {estado
        ? PROVEDORES.filter((p) => !info(p).configurado).map((p) => (
            <p key={p} className="entregas-erro" role="alert">
              <strong>{NAO_CONFIGURADA[p]}.</strong> {DESLIGADA[p]}
            </p>
          ))
        : null}
      {testes.length ? (
        <p className="entregas-nota">
          Ambiente de teste {testes.map((p) => DA[p]).join(", ").replace(/, ([^,]+)$/, " e $1")}: nenhum entregador de verdade é chamado e nada é cobrado.
          {testes.includes("uber") ? " No Uber, um entregador simulado aceita e anda com o pedido sozinho." : ""}
        </p>
      ) : null}
        {erroCarga ? <p className="entregas-erro" role="alert">{erroCarga}</p> : null}
      {erro ? <p className="entregas-erro" role="alert">{erro}</p> : null}
      {aviso ? <p className="entregas-aviso" role="status">{aviso}</p> : null}

      <div className="entregas-abas-modo" role="tablist" aria-label="Modo de entrega">
        <button
          type="button"
          role="tab"
          aria-selected={abaEntregas === "apps"}
          className={abaEntregas === "apps" ? "entregas-aba-btn is-ativa" : "entregas-aba-btn"}
          onClick={() => setAbaEntregas("apps")}
        >
          Apps (Lalamove / Uber / Motoboys BH)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={abaEntregas === "motoboy"}
          className={abaEntregas === "motoboy" ? "entregas-aba-btn is-ativa" : "entregas-aba-btn"}
          onClick={() => setAbaEntregas("motoboy")}
        >
          Motoboy próprio &amp; Lotes
        </button>
      </div>

      {abaEntregas === "motoboy" ? <PainelMotoboyProprio /> : (
      <div className="entregas-grade">
        <section className="entregas-cartao" aria-labelledby="ent-nova">
          <h2 id="ent-nova">Nova entrega</h2>
          {preVenda ? <p className="entregas-pv">Pré-venda do site <strong>{preVenda.codigo}</strong>. Confirme o endereço com o cliente no WhatsApp.</p> : null}
          <form
            className="entregas-form"
            onSubmit={(ev) => {
              ev.preventDefault();
              void cotar();
            }}
          >
            <fieldset className="entregas-provedores">
              <legend>Cotar com</legend>
              {([
                ["ambos", "Comparar todas", ambosConfigurados],
                ["lalamove", "Lalamove", info("lalamove").configurado],
                ["uber", "Uber Direct", info("uber").configurado],
                ["motoboysbh", "Motoboys BH", info("motoboysbh").configurado],
              ] as Array<[Escolha, string, boolean]>).map(([valor, rotulo, ligado]) => (
                <label key={valor} className={ligado ? undefined : "entregas-desligado"}>
                  <input type="radio" name="provedor" value={valor} checked={escolhaAtual === valor} disabled={!ligado} onChange={() => { setEscolha(valor); limparCotacao(); }} />
                  <span>{rotulo}</span>
                </label>
              ))}
            </fieldset>
            <label>
              <span>Endereço do cliente</span>
              <input value={endereco} onChange={(e) => { setEndereco(e.target.value); limparCotacao(); }} placeholder="Rua, número, bairro" autoComplete="off" required minLength={6} />
            </label>
            <label>
              <span>CEP do cliente</span>
              <input
                value={cep}
                onChange={(e) => { setCep(formatarCep(e.target.value)); setBairroConfirmado(""); limparCotacao(); }}
                inputMode="numeric"
                autoComplete="postal-code"
                placeholder="00000-000"
                required
                aria-invalid={area.status === "fora" || area.status === "confirmar"}
                aria-describedby="ent-area-cep"
              />
            </label>
            <AreaCep area={area} bairroConfirmado={bairroConfirmado} onEscolher={(bairro) => { setBairroConfirmado(bairro); limparCotacao(); }} />
            <label>
              <span>Complemento e referência <small>(opcional)</small></span>
              <input value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="Apto, bloco, ponto de referência" autoComplete="off" />
            </label>
            <details className="entregas-ponto">
              <summary>Corrigir o ponto no mapa</summary>
              <p>Se o endereço for localizado no lugar errado, cole a latitude e a longitude certas (do Google Maps ou do OpenStreetMap).</p>
              <div>
                <label><span>Latitude</span><input value={lat} onChange={(e) => { setLat(e.target.value); limparCotacao(); }} inputMode="decimal" placeholder="-19.88" /></label>
                <label><span>Longitude</span><input value={lng} onChange={(e) => { setLng(e.target.value); limparCotacao(); }} inputMode="decimal" placeholder="-43.86" /></label>
              </div>
            </details>
            <button type="submit" className="entregas-botao" disabled={!podeCotar || ocupado !== null || endereco.trim().length < 6 || !cepLiberado} title={algumConfigurado ? undefined : NAO_CONFIGURADA.lalamove}>
              {ocupado === "cotar" ? "Cotando…" : escolhaAtual === "ambos" ? `Cotar nas ${ligados.length}` : "Cotar entrega"}
            </button>
          </form>

          {cotacoes.length ? (
            <div className="entregas-cotacao" aria-live="polite">
              {cotacoes.length > 1 ? <p className="entregas-dica">Escolha por qual chamar. A mais barata já vem marcada.</p> : null}
              <div className="entregas-opcoes" role={cotacoes.length > 1 ? "radiogroup" : undefined} aria-label={cotacoes.length > 1 ? "Cotações" : undefined}>
                {cotacoes.map((c) => {
                  const p = provedorDe(c);
                  const marcada = c.id === escolhida;
                  return (
                    <div key={c.id} className={`entregas-opcao${marcada ? " entregas-opcao-marcada" : ""}`}>
                      <label className="entregas-preco">
                        {cotacoes.length > 1 ? <input type="radio" name="cotacao" checked={marcada} onChange={() => setEscolhida(c.id)} /> : null}
                        <span>Preço {DA[p]}</span>
                        <strong>{preco(c.precoTotal, c.moeda)}</strong>
                      </label>
                      <dl>
                        <div><dt>Prazo</dt><dd>{prazo(c, p)}</dd></div>
                        {c.cotacaoExpiraEm ? <div><dt>Cotação vale até</dt><dd>{hora(c.cotacaoExpiraEm)}{vencida(c) ? " (venceu)" : ""}</dd></div> : null}
                        {c.distanciaM != null ? <div><dt>Distância</dt><dd>{km(c.distanciaM)}</dd></div> : null}
                      </dl>
                    </div>
                  );
                })}
              </div>
              {falhasCotacao.map((f) => (
                <p key={f.provedor} className="entregas-erro">{NOME[f.provedor]}: {f.mensagem}</p>
              ))}
              {cotacao ? (
                <>
                  <dl>
                    <div className="entregas-largo"><dt>Endereço localizado</dt><dd>{cotacao.encontrado || cotacao.endereco} · <a href={mapa(cotacao.lat, cotacao.lng)} target="_blank" rel="noreferrer">ver no mapa</a></dd></div>
                  </dl>
                  <p className="entregas-dica">Ponto errado? Corrija o endereço ou o ponto no mapa e cote de novo.</p>
                  {manual ? (
                    <div className="entregas-manual" role="note">
                      <p>A Motoboys BH ainda é chamada no painel dela: a integração só cota por enquanto. Peça o motoboy lá, confira se o valor bate com esta cotação ({preco(cotacao.precoTotal, cotacao.moeda)}) e avise o cliente no WhatsApp.</p>
                      <a className="entregas-botao entregas-botao-forte" href={MOTOBOYSBH_PAINEL} target="_blank" rel="noreferrer">Abrir o painel da Motoboys BH</a>
                    </div>
                  ) : (
                  <form
                    className="entregas-form"
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      void chamar();
                    }}
                  >
                    <label><span>Nome de quem recebe</span><input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="off" required minLength={2} /></label>
                    <label><span>Telefone de quem recebe</span><input value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" placeholder="(31) 99999-9999" autoComplete="off" required /></label>
                    <button type="submit" className="entregas-botao entregas-botao-forte" disabled={!info(provedorDe(cotacao)).configurado || ocupado !== null || expirada || nome.trim().length < 2 || telefone.replace(/\D/g, "").length < 10}>
                      {ocupado === "chamar" ? "Chamando…" : cotacoes.length > 1 ? `Chamar entregador (${CURTO[provedorDe(cotacao)]})` : "Chamar entregador"}
                    </button>
                  </form>
                  )}
                </>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="entregas-cartao" aria-labelledby="ent-lista">
          <div className="entregas-lista-topo">
            <h2 id="ent-lista">Entregas chamadas</h2>
            <button type="button" className="entregas-link" onClick={() => void carregar()} disabled={ocupado !== null}>Recarregar</button>
          </div>
          {entregasComparaveis.length > 0 ? (
            <div className="entregas-resumo-frete" role="status">
              <span><strong>Cobrado dos clientes:</strong> {formatarTaxaCentavos(totalCobradoCentavos)}</span>
              <span><strong>Pago aos entregadores:</strong> {formatarTaxaCentavos(totalPagoCentavos)}</span>
              <span className={diferencaFreteCentavos < 0 ? "entregas-frete-negativo" : "entregas-frete-positivo"}>
                <strong>Saldo de frete ({entregasComparaveis.length}):</strong> {diferencaFreteCentavos >= 0 ? "+" : "−"}{formatarTaxaCentavos(Math.abs(diferencaFreteCentavos))}
              </span>
            </div>
          ) : null}
          {estado?.taxasBairro?.length ? (
            <details className="entregas-taxas-painel">
              <summary>Taxas e bairros atendidos ({estado.taxasBairro.filter((b) => b.ativo).length}/{estado.taxasBairro.length} ativos)</summary>
              <div className="entregas-taxas-lista">
                {estado.taxasBairro.map((tb) => {
                  const ed = taxasEdit[tb.bairro] ?? { ativo: tb.ativo, valorReais: (tb.taxaCentavos / 100).toFixed(2).replace(".", ",") };
                  return (
                    <div key={tb.bairro} className="entregas-taxa-linha">
                      <label className="entregas-taxa-ativo">
                        <input
                          type="checkbox"
                          checked={ed.ativo}
                          onChange={(e) => setTaxasEdit((prev) => ({ ...prev, [tb.bairro]: { ...ed, ativo: e.target.checked } }))}
                        />
                        <span>{tb.bairro}</span>
                      </label>
                      <label className="entregas-taxa-valor">
                        <span>R$</span>
                        <input
                          value={ed.valorReais}
                          inputMode="decimal"
                          onChange={(e) => setTaxasEdit((prev) => ({ ...prev, [tb.bairro]: { ...ed, valorReais: e.target.value } }))}
                        />
                      </label>
                      <button
                        type="button"
                        className="entregas-botao entregas-botao-claro"
                        disabled={ocupado !== null}
                        onClick={() => void salvarTaxaBairro(tb.bairro)}
                      >
                        {ocupado === `taxa-${tb.bairro}` ? "Salvando…" : "Salvar"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </details>
          ) : null}
          {!estado ? <p className="entregas-vazio">Carregando…</p> : estado.entregas.length === 0 ? (
            <p className="entregas-vazio">Nenhuma entrega chamada ainda.</p>
          ) : (
            <ul className="entregas-lista">
              {estado.entregas.map((ent) => {
                const p = provedorDe(ent);
                const ligado = info(p).configurado;
                return (
                  <li key={ent.id} className="entregas-item">
                    <header>
                      <div>
                        <strong>{ent.clienteNome || "Cliente"}{ent.codigo ? ` · ${ent.codigo}` : ""}</strong>
                        <time dateTime={ent.criadoEm}>{dataHora(ent.criadoEm)}</time>
                      </div>
                      <span className="entregas-etiquetas">
                        <span className={`entregas-provedor entregas-provedor-${p}`}>{CURTO[p]}</span>
                        <span className={`entregas-status entregas-status-${ent.status.toLowerCase()}`}>{STATUS[ent.status] || ent.status}</span>
                      </span>
                    </header>
                    <p className="entregas-end">{ent.endereco}{ent.complemento ? ` (${ent.complemento})` : ""}</p>
                    <dl>
                      <div><dt>Pedido {CURTO[p]}</dt><dd>{ent.orderId}{ent.sandbox ? " · teste" : ""}</dd></div>
                      <div><dt>Frete pago</dt><dd>{preco(ent.precoTotal, ent.moeda)}{typeof ent.taxaClienteCentavos === "number" ? ` (cliente: ${formatarTaxaCentavos(ent.taxaClienteCentavos)})` : ""}</dd></div>
                      <div>
                        <dt>Entregador</dt>
                        <dd>
                          {ent.entregador?.nome ? (
                            <>
                              {ent.entregador.nome}
                              {ent.entregador.veiculo ? ` · ${ent.entregador.veiculo}` : ""}
                              {ent.entregador.placa ? ` · placa ${ent.entregador.placa}` : ""}
                              {ent.entregador.telefone ? <> · <a href={`tel:${ent.entregador.telefone}`}>{ent.entregador.telefone}</a></> : null}
                            </>
                          ) : ENCERRADA.has(ent.status) ? "—" : "Aguardando um entregador aceitar"}
                        </dd>
                      </div>
                      <div><dt>Atualizado</dt><dd>{dataHora(ent.atualizadoEm)}</dd></div>
                    </dl>
                    <details className="entregas-ocorrencia-painel">
                      <summary>
                        {ent.ocorrencia ? `Ocorrência: ${OCORRENCIA_ROTULO[ent.ocorrencia] ?? ent.ocorrencia}` : "Registrar ocorrência / reentrega"}
                      </summary>
                      <div className="entregas-ocorrencia-form">
                        <select
                          value={(ocorrenciasEdit[ent.id] ?? { tipo: ent.ocorrencia ?? "", nota: ent.ocorrenciaNota ?? "" }).tipo}
                          onChange={(e) => {
                            const atual = ocorrenciasEdit[ent.id] ?? { tipo: ent.ocorrencia ?? "", nota: ent.ocorrenciaNota ?? "" };
                            setOcorrenciasEdit((prev) => ({ ...prev, [ent.id]: { ...atual, tipo: e.target.value } }));
                          }}
                        >
                          {Object.entries(OCORRENCIA_ROTULO).map(([valor, rotulo]) => (
                            <option key={valor} value={valor}>{rotulo}</option>
                          ))}
                        </select>
                        <input
                          maxLength={160}
                          placeholder="Detalhe opcional (ex.: reagendado p/ 16h)"
                          value={(ocorrenciasEdit[ent.id] ?? { tipo: ent.ocorrencia ?? "", nota: ent.ocorrenciaNota ?? "" }).nota}
                          onChange={(e) => {
                            const atual = ocorrenciasEdit[ent.id] ?? { tipo: ent.ocorrencia ?? "", nota: ent.ocorrenciaNota ?? "" };
                            setOcorrenciasEdit((prev) => ({ ...prev, [ent.id]: { ...atual, nota: e.target.value } }));
                          }}
                        />
                        <button
                          type="button"
                          className="entregas-botao entregas-botao-claro"
                          disabled={ocupado !== null}
                          onClick={() => void salvarOcorrencia(ent)}
                        >
                          {ocupado === `ocorrencia-${ent.id}` ? "Salvando…" : "Salvar ocorrência"}
                        </button>
                      </div>
                    </details>
                    <footer>
                      {ent.shareLink ? <a className="entregas-link" href={ent.shareLink} target="_blank" rel="noreferrer">{p === "uber" ? "Acompanhar no Uber" : p === "motoboysbh" ? "Acompanhar na Motoboys BH" : "Acompanhar na Lalamove"}</a> : null}
                      <span className="entregas-acoes">
                        <button type="button" className="entregas-botao entregas-botao-claro" onClick={() => void agir(ent, "atualizar")} disabled={!ligado || ocupado !== null}>
                          {ocupado === `atualizar-${ent.id}` ? "Atualizando…" : "Atualizar status"}
                        </button>
                        {PODE_CANCELAR.has(ent.status) ? (
                          <button type="button" className="entregas-botao entregas-botao-perigo" onClick={() => void agir(ent, "cancelar")} disabled={!ligado || ocupado !== null}>
                            {ocupado === `cancelar-${ent.id}` ? "Cancelando…" : "Cancelar"}
                          </button>
                        ) : null}
                      </span>
                    </footer>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      )}
    </div>
  );
}
