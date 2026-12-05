"use client";

/* eslint-disable @next/next/no-html-link-for-pages -- Links nativos: a navegação do cliente falha no Vinext em produção. */

import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import MarcaUniao from "../shop/MarcaUniao";
import { trackEvent } from "../analytics";
import { registrarEtapa } from "../funil";
import { listarBairros, lojaDoBairro } from "../entrega-bairro";
import { carregarEntregaEscolhida } from "./entrega-escolhida";
import { readPreferredUnitId } from "../preferred-unit";
import { buildWhatsAppUrl, PUBLIC_UNITS, type Unit } from "../site-config";
import UnitStatusBadge, { getUnitOpenStatus } from "../UnitStatusBadge";
import { carregarDadosCliente, esquecerDadosCliente, guardarDadosCliente } from "./dados-cliente";
import { carregarUltimoPedido, guardarUltimoPedido, repetirPedido, type ItemCatalogo, type ItemUltimoPedido } from "./ultimo-pedido";
import { IconLixeira, IconMais, IconMenos, IconSacola, IconLoja, IconVoltar, IconWhats, IconCestaArte, IconCaminhaoArte, IconFinalizarArte } from "./ReservaIcons";
import CestaSugestoes from "./CestaSugestoes";
import AvaliacoesCesta from "./AvaliacoesCesta";
import DestaquesSemana from "../shop/DestaquesSemana";
import { gerarCodigoPedido, trocoValido, ajustarLimitesAoVivo, atualizarReserva, adicionar, definirQtd, tetoDoItem, definirSelecao, descontoCentavos, FORMAS_PAGAMENTO, itemAtivo, selecionarTodos, formatarCentavos, limpar, nomePedidoItem, precoUnitarioReserva, subtotalDeTabelaCentavos, taxaDoBairro, TAXA_ENTREGA_CENTAVOS, mensagemReserva, subtotalCentavos, totalItens, exigeReceita } from "./reserva-store";
import { useReserva } from "./useReserva";
import { useDisponibilidade } from "./useDisponibilidade";
import { avisosDaCesta } from "../disponibilidade";
import { podeCompartilhar, prepararReceita, type ReceitaPronta } from "./preparar-receita";
import { normalizarTelefone, TEXTO_CONSENTIMENTO } from "./lembrete-recompra";
import { TEXTO_CONSENTIMENTO_CESTA } from "../cesta-esquecida";
import { TEXTO_CONSENTIMENTO_AVALIACAO } from "../avaliacao-google";
import { buscarCestaParaRetomar, enviarCestaEsquecida } from "./salvar-cesta-esquecida";
import { AJUDA_AVISO_RETIRADA, TEXTO_AVISO_RETIRADA } from "../retirada";
import { AVISO_DADOS_CLIENTE } from "../cliente-pedido";
import LinhasConfianca from "../shop/LinhasConfianca";
import PosCliqueWhats from "./PosCliqueWhats";
import { faixaAplicavel, proximaFaixa } from "../promocao-quantidade-tipos";
import { comViewTransition } from "../shop/animacoes";
import { eanDaFoto } from "../nacoes-unidas/produtos/imagens";

type Passo = 1 | 2 | 3;
const BAIRROS = listarBairros(PUBLIC_UNITS);

/**
 * Reserva em 3 passos, igual ao protótipo: 1 Itens, 2 Loja e forma de receber (retirar ou receber em casa),
 * 3 Revisar e enviar pelo WhatsApp. Nome, endereço, celular e pagamento vão na mensagem e, ao enviar, para a pré-venda
 * (cliente-pedido.ts, apagados ao concluir; o aviso fica ao lado do botão). Nunca vão para o analytics.
 */
export default function ReservaFluxo() {
  const estado = useReserva();
  // Disponibilidade ao vivo: o catálogo publicado pode estar alguns minutos atrás do estoque da loja.
  const vivo = useDisponibilidade(estado.itens.length > 0);
  const avisos = avisosDaCesta(estado.itens, vivo);
  const avisoDe = (id: string) => avisos.find((a) => a.id === id);
  const acabaram = avisos.filter((a) => a.tipo === "acabou");
  useEffect(() => {
    if (vivo) atualizarReserva((s) => ajustarLimitesAoVivo(s, vivo));
  }, [vivo]);
  const [passo, setPasso] = useState<Passo>(1);
  // Ao mudar de passo, o botão que foi apertado some: o foco vai para o título do passo novo (leitor de tela anuncia onde está; teclado não volta ao topo).
  const tituloPasso = useRef<HTMLHeadingElement>(null);
  const primeiroPasso = useRef(true);
  useEffect(() => {
    if (primeiroPasso.current) {
      primeiroPasso.current = false;
      return;
    }
    tituloPasso.current?.focus();
  }, [passo]);
  const preferida = useSyncExternalStore(
    (fn) => {
      window.addEventListener("uf-preferred-unit", fn);
      return () => window.removeEventListener("uf-preferred-unit", fn);
    },
    () => readPreferredUnitId(),
    () => null,
  );
  const [escolhida, setLojaId] = useState<Unit["id"] | null>(null);
  const lojaId: Unit["id"] = escolhida ?? preferida ?? "nacoes";
  const [nome, setNome] = useState("");
  const [rua, setRua] = useState("");
  const [bairro, setBairro] = useState("");
  const [pagamento, setPagamento] = useState("");
  // Entrega em dinheiro: pergunta se precisa de troco. "" = ainda não respondeu; "sem" = não precisa; "para" = precisa, com o valor digitado.
  const [troco, setTroco] = useState<"" | "sem" | "para">("");
  const [trocoTexto, setTrocoTexto] = useState("");
  // Código curto do pedido, criado uma vez por visita ao fluxo (aparece na mensagem para a loja achar a conversa).
  const [codigoPedido] = useState(gerarCodigoPedido);
  const preVendaRequestId = useRef("");
  // Lembrete de recompra: caixa DESMARCADA por padrão (LGPD: consentimento explícito). Só marcada o nome e o celular vão ao servidor.
  const [querLembrete, setQuerLembrete] = useState(false);
  const [querAvisoCesta, setQuerAvisoCesta] = useState(false);
  const [querAvaliacao, setQuerAvaliacao] = useState(false);
  const [celularLembrete, setCelularLembrete] = useState("");
  // Retirada: WhatsApp opcional só para o aviso de "pedido pronto" (vazio = a equipe responde na conversa do pedido).
  const [celularAviso, setCelularAviso] = useState("");
  const [tentou, setTentou] = useState(false);
  const [editando, setEditando] = useState(true);
  // Depois do toque em "Enviar pedido pelo WhatsApp": lembra o cliente de tocar em enviar dentro do WhatsApp.
  const [enviado, setEnviado] = useState(false);
  const [avisoReceita, setAvisoReceita] = useState(false);
  // Foto da receita (medicamento com receita ou controlado): fica só neste aparelho, nunca vai para o servidor do site.
  const [receita, setReceita] = useState<ReceitaPronta | null>(null);
  const [levoReceita, setLevoReceita] = useState(false);
  const [erroReceita, setErroReceita] = useState("");
  async function escolherReceita(arquivo: File | undefined) {
    if (!arquivo) return;
    setErroReceita("");
    try {
      setReceita(await prepararReceita(arquivo));
      setLevoReceita(false);
    } catch {
      setErroReceita("Não consegui abrir essa foto. Tire outra foto da receita ou escolha uma imagem (JPG ou PNG).");
    }
  }
  // Funil: a visita abriu a cesta com itens (conta uma vez por visita).
  const temItens = estado.itens.length > 0;
  useEffect(() => {
    if (temItens) registrarEtapa("cesta");
  }, [temItens]);
  // Hora atual só no navegador (o servidor não sabe se a loja está aberta): para o aviso de loja fechada.
  const [agora, setAgora] = useState<Date | null>(null);
  // Nome e endereço do último pedido, guardados só neste aparelho.
  const [lembrado, setLembrado] = useState(false);
  // Último pedido enviado neste aparelho (nomes e quantidades), para "Repetir meu último pedido agora".
  const [ultimo, setUltimo] = useState<ItemUltimoPedido[]>([]);
  const [repetindo, setRepetindo] = useState(false);
  const [faltaram, setFaltaram] = useState<string[]>([]);
  useEffect(() => {
    const salvo = carregarDadosCliente();
    /* eslint-disable react-hooks/set-state-in-effect -- lê o armazenamento do navegador uma vez, depois que a página abre */
    setAgora(new Date());
    setUltimo(carregarUltimoPedido());
    if (salvo) {
      setNome(salvo.nome);
      setRua(salvo.rua);
      setBairro(salvo.bairro);
      setLembrado(true);
      setEditando(false);
    }
    // Bairro escolhido na faixa "Entregar em" da home: vem marcado quando a pessoa ainda não tem endereço salvo.
    const escolhido = carregarEntregaEscolhida();
    if (escolhido && !salvo?.bairro) setBairro(escolhido);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  const retomando = useRef(false);
  useEffect(() => {
    if (typeof window === "undefined" || retomando.current) return;
    const id = new URLSearchParams(window.location.search).get("cesta");
    if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
    retomando.current = true;
    void buscarCestaParaRetomar(id).then((itens) => {
      if (!itens?.length) return;
      atualizarReserva((s) => {
        let proximo = s;
        for (const item of itens) {
          proximo = adicionar(proximo, {
            unitId: item.unitId ?? "nacoes",
            nome: item.nome,
            precoCentavos: item.precoCentavos,
            foto: item.foto,
            slug: item.slug,
            variante: item.variante,
          }, item.quantidade);
        }
        return proximo;
      });
      const url = new URL(window.location.href);
      url.searchParams.delete("cesta");
      window.history.replaceState(null, "", url);
    }).catch(() => {
      retomando.current = false;
    });
  }, []);

  // Entrega liberada mesmo com receita/controlado (dono autorizou).

  const modo = estado.modo;
  const retirar = modo === "retirar";
  const unidadeEntrega = bairro ? lojaDoBairro(PUBLIC_UNITS, bairro) : null;
  const unidade = (retirar ? PUBLIC_UNITS.find((u) => u.id === lojaId) : unidadeEntrega) ?? PUBLIC_UNITS[0];
  const total = totalItens(estado);
  const marcados = estado.itens.filter(itemAtivo).length;
  const todosMarcados = marcados === estado.itens.length;
  const subtotal = formatarCentavos(subtotalCentavos(estado.itens));
  const taxaDoLocal = taxaDoBairro(bairro);
  const taxaEntrega = retirar ? 0 : (taxaDoLocal ?? 0);
  const totalCentavos = subtotalCentavos(estado.itens) + taxaEntrega;
  const totalComTaxa = formatarCentavos(totalCentavos);
  const perguntaTroco = !retirar && pagamento === "Dinheiro";
  const valorTroco = troco === "para" ? trocoValido(trocoTexto, totalCentavos) : null;
  // 0 = sem troco; centavos = troco para; undefined = não se aplica ou ainda sem resposta válida.
  const trocoCentavos = !perguntaTroco ? undefined : troco === "sem" ? 0 : valorTroco ?? undefined;
  const trocoPendente = perguntaTroco && trocoCentavos === undefined;
  const descontos = descontoCentavos(estado.itens);
  const subtotalTabela = formatarCentavos(subtotalDeTabelaCentavos(estado.itens));

  const nomeOk = nome.trim().length >= 2;
  const celularOk = normalizarTelefone(celularLembrete) !== null;
  const lembretePendente = (querLembrete || querAvisoCesta || querAvaliacao) && !celularOk;

  useEffect(() => {
    if (passo !== 3 || enviado || !querAvisoCesta || !celularOk || nome.trim().length < 2) return;
    if (estado.itens.filter(itemAtivo).some((i) => i.receita)) return;
    if (!preVendaRequestId.current) preVendaRequestId.current = window.crypto.randomUUID();
    const corpo = JSON.stringify({
      requestId: preVendaRequestId.current,
      consentimento: { consentimento: true, nome: nome.trim(), telefone: celularLembrete },
      itens: estado.itens.filter(itemAtivo).map((item) => ({
        nome: nomePedidoItem(item),
        quantidade: item.qtd,
        precoCentavos: precoUnitarioReserva(item),
        foto: item.foto ?? null,
        slug: item.slug,
        unitId: item.unitId,
        variante: item.variante,
      })),
    });
    const timer = window.setTimeout(() => enviarCestaEsquecida(corpo), 2000);
    const aoSair = () => enviarCestaEsquecida(corpo);
    window.addEventListener("pagehide", aoSair);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pagehide", aoSair);
    };
  }, [passo, enviado, querAvisoCesta, celularOk, celularLembrete, nome, estado.itens]);

  const avisoOk = normalizarTelefone(celularAviso) !== null;
  const avisoInvalido = celularAviso.trim() !== "" && !avisoOk;
  // Nome e endereço (na entrega) preenchem o formulário; o celular é obrigatório nos dois modos. Sem os dados, o pedido não é enviado.
  const valido = retirar ? nomeOk : nomeOk && rua.trim().length >= 3 && unidadeEntrega !== null;
  const celularFaltando = tentou && !avisoOk;

  function ir(proximo: Passo) {
    if (proximo === 2) registrarEtapa("entrega");
    if (proximo === 3) registrarEtapa("finalizar");
    comViewTransition(() => setPasso(proximo));
    setTentou(false);
    if (typeof window !== "undefined") window.scrollTo({ top: 0 });
  }

  const mostrarForm = editando || !valido || (!retirar && !avisoOk);

  /** Depois de um erro de preenchimento, o foco vai para o primeiro campo inválido (WCAG 3.3.1): o alerta diz o que falta e o cursor já está lá. */
  function focarPrimeiroInvalido() {
    window.setTimeout(() => document.querySelector<HTMLElement>('main [aria-invalid="true"]')?.focus(), 0);
  }

  function salvar() {
    if (valido) setEditando(false);
    else {
      setTentou(true);
      focarPrimeiroInvalido();
    }
  }

  function revisar() {
    if (!valido || !avisoOk) {
      setTentou(true);
      focarPrimeiroInvalido();
      return;
    }
    trackEvent("reserva_revisar", { modo, itens: estado.itens.filter(itemAtivo).length });
    guardarDadosCliente(retirar ? { nome } : { nome, rua, bairro });
    setLembrado(true);
    ir(3);
  }

  function registrarPreVenda() {
    if (typeof window === "undefined") return;
    if (!preVendaRequestId.current) preVendaRequestId.current = window.crypto.randomUUID();
    const dados = {
      requestId: preVendaRequestId.current,
      codigo: codigoPedido,
      unidade: unidade.id,
      modo,
      // O slug deixa o servidor achar o código de barras no catálogo.
      itens: estado.itens.filter(itemAtivo).map((item) => ({ nome: nomePedidoItem(item), quantidade: item.qtd, precoCentavos: precoUnitarioReserva(item), ...(item.slug ? { slug: item.slug } : {}) })),
      ...(retirar && avisoOk ? { avisoTelefone: celularAviso } : {}),
      ...(exigeReceita(estado.itens) ? { comReceita: true } : {}),
      // Nome, endereço, celular (opcional) e pagamento: a equipe vê na fila de separação (cliente-pedido.ts).
      cliente: {
        nome: nome.trim(),
        ...(retirar ? {} : { rua: rua.trim(), bairro }),
        ...(avisoOk ? { telefone: celularAviso } : {}),
        ...(pagamento ? { pagamento } : {}),
        ...(trocoCentavos !== undefined ? { trocoCentavos } : {}),
      },
      ...(querLembrete && celularOk ? { lembrete: { consentimento: true, nome: nome.trim(), telefone: celularLembrete } } : {}),
      ...(querAvaliacao && celularOk ? { avaliacao: { consentimento: true, nome: nome.trim(), telefone: celularLembrete } } : {}),
    };
    const corpo = JSON.stringify(dados);
    const enviado = navigator.sendBeacon?.("/api/pre-vendas", new Blob([corpo], { type: "application/json" })) ?? false;
    if (!enviado) {
      void fetch("/api/pre-vendas", { method: "POST", headers: { "content-type": "application/json" }, body: corpo, keepalive: true }).catch(() => {});
    }
  }

  const titulo = passo === 1 ? "Revisar itens" : passo === 2 ? "Como receber" : "Enviar pedido";
  const ajuda = passo === 1 ? "Confira os produtos e quantidades antes de continuar." : passo === 2 ? "Escolha retirar na loja ou receber em casa. A taxa aparece na hora." : "Revise tudo e envie pelo WhatsApp. A loja responde em até 5 minutos no horário de funcionamento para confirmar estoque e prazo.";

  async function repetir() {
    setRepetindo(true);
    try {
      const [comuns, restritos, dadosApresentacoes] = await Promise.all([
        fetch("/dados/nacoes/catalogo-busca.json").then((r) => r.json()) as Promise<Array<{ nome: string; precoCentavos: number; foto: string | null }>>,
        fetch("/dados/nacoes/restritos-busca.json").then((r) => r.json()) as Promise<Array<{ nome: string; precoCentavos: number | null; tipo: "receita" | "controlados" }>>,
        fetch("/api/apresentacoes-produto", { cache: "no-store" }).then((r) => r.json()) as Promise<{ apresentacoes?: Array<{ ean: string; id: string; nome: string; precoCentavos: number; foto: string | null }> }>,
      ]);
      const porEan: Record<string, Array<{ id: string; nome: string; precoCentavos: number; foto: string | null }>> = {};
      for (const a of dadosApresentacoes.apresentacoes ?? []) (porEan[a.ean] ??= []).push(a);
      const comApresentacoes = (item: { nome: string; precoCentavos: number | null; foto?: string | null; tipo?: "receita" | "controlados" }): ItemCatalogo => {
        const ean = eanDaFoto(item.nome);
        return { ...item, apresentacoes: ean ? porEan[ean] : undefined };
      };
      const catalogo: ItemCatalogo[] = [...comuns.map((c) => comApresentacoes({ nome: c.nome, precoCentavos: c.precoCentavos, foto: c.foto })), ...restritos.map((c) => comApresentacoes({ nome: c.nome, precoCentavos: c.precoCentavos, tipo: c.tipo }))];
      let faltou: string[] = [];
      atualizarReserva((s) => {
        const r = repetirPedido(s, ultimo, catalogo, "nacoes");
        faltou = r.faltaram;
        return r.estado;
      });
      setFaltaram(faltou);
      trackEvent("reserva_repetir", { itens: ultimo.length, faltaram: faltou.length });
    } catch {
      setFaltaram(ultimo.map((i) => i.nome));
    } finally {
      setRepetindo(false);
    }
  }

  if (estado.itens.length === 0) {
    return (
      <div className="fluxo-reserva" data-clarity-mask="true">
        <header className="fluxo-topo">
          <a className="fluxo-voltar" href="/nacoes-unidas/produtos" aria-label="Voltar para os produtos"><IconVoltar size={26} /></a>
          <h1>Minha cesta</h1>
        </header>
        <div className="fluxo-vazio">
          {enviado ? (
            <>
              <strong>Sua cesta foi limpa.</strong>
              <p>O pedido foi preparado no WhatsApp. Confira a conversa e toque em enviar para concluir.</p>
            </>
          ) : (
            <>
              <strong>Sua cesta está vazia.</strong>
              <p>Escolha seus produtos sem pagar nada aqui — você só paga na retirada na loja ou na entrega em casa.</p>
            </>
          )}
          {ultimo.length > 0 ? (
            <button type="button" className="fluxo-botao fluxo-botao-repetir" disabled={repetindo} onClick={repetir}>
              {repetindo ? "Procurando seus produtos…" : `Repetir meu último pedido agora (${ultimo.reduce((n, i) => n + i.qtd, 0)} ${ultimo.reduce((n, i) => n + i.qtd, 0) === 1 ? "item" : "itens"})`}
            </button>
          ) : null}
          {faltaram.length > 0 ? <p className="fluxo-faltaram" role="status">Não achamos hoje: {faltaram.join(", ")}. Procure na loja ou pelo WhatsApp.</p> : null}
          <a className="fluxo-botao" href="/nacoes-unidas/produtos">Ver produtos</a>
        </div>
      </div>
    );
  }

  const tabelaItens = (
    <>
        <p className="entrega-colunas" aria-hidden="true"><span>Item</span><span>Preço</span><span>Quantidade</span><span>Total</span></p>
        <ul className="entrega-itens">
          {estado.itens.filter(itemAtivo).map((item) => (
            <li key={item.id}>
              <div className="entrega-item-prod">
                <span className="fluxo-item-foto">{item.foto ? <img src={item.foto} alt="" width="52" height="52" /> : null}<b className="fluxo-item-qtd" aria-hidden="true">{item.qtd}</b></span>
                <strong className="fluxo-item-nome">{nomePedidoItem(item)}{item.receita ? <span className="fluxo-item-receita">{item.receita === "controlado" ? "Controlado · receita retida" : "Exige receita"}</span> : null}{faixaAplicavel(item.promocao, item.qtd) ? <span className="fluxo-item-receita">Faixa de {faixaAplicavel(item.promocao, item.qtd)?.quantidade} unidades aplicada</span> : proximaFaixa(item.promocao, item.qtd) ? <span className="fluxo-item-receita">Leve {proximaFaixa(item.promocao, item.qtd)?.quantidade}, pague {formatarCentavos(proximaFaixa(item.promocao, item.qtd)?.precoUnitarioCentavos ?? 0)} cada</span> : null}</strong>
                {avisoDe(item.id)?.tipo === "acabou" ? <span className="fluxo-aviso-estoque" role="alert">Acabou na loja agora. Toque em &ldquo;Editar minha cesta&rdquo; abaixo para tirar este item e continuar.</span> : null}
              </div>
              <span className="entrega-item-preco">{formatarCentavos(precoUnitarioReserva(item))}</span>
              <span className="entrega-item-qtd">{item.qtd} {item.qtd === 1 ? "unidade" : "unidades"}</span>
              <b className="entrega-item-total">{formatarCentavos(precoUnitarioReserva(item) * item.qtd)}</b>
            </li>
          ))}
        </ul>
    </>
  );

  const temControlado = estado.itens.some((i) => itemAtivo(i) && (i.receita === "controlado" || /ritalina|controlado/i.test(i.nome)));
  function concluirEnvio() {
    registrarPreVenda();
    guardarUltimoPedido(estado.itens.filter(itemAtivo));
    registrarEtapa("enviar");
    setEnviado(true);
    atualizarReserva(limpar);
  }
  function confirmarEnvio() {
    concluirEnvio();
    setAvisoReceita(false);
    window.open(href, "_blank");
  }
  const enviarWhats = (classe: string) => acabaram.length > 0 ? (
    <button type="button" className={classe} disabled><IconWhats size={24} /> Tire o que acabou para enviar</button>
  ) : !valido || !avisoOk ? (
    <button type="button" className={classe} disabled><IconWhats size={24} /> Complete nome, endereço e celular</button>
  ) : pagamento && trocoPendente ? (
    <button type="button" className={classe} disabled><IconWhats size={24} /> Informe o troco</button>
  ) : pagamento && lembretePendente ? (
    <button type="button" className={classe} disabled><IconWhats size={24} /> Informe o WhatsApp</button>
  ) : pagamento ? (
    temControlado ? (
      <button type="button" className={classe} onClick={() => setAvisoReceita(true)}>
        <IconWhats size={24} /> Enviar pedido pelo WhatsApp
      </button>
    ) : (
      <a className={classe} href={href} target="_blank" rel="noreferrer" data-track-event="whatsapp_click" data-track-unit={unidade.id} data-track-source="reserva_envio" onClick={concluirEnvio}>
        <IconWhats size={24} /> Enviar pedido pelo WhatsApp
      </a>
    )
  ) : (
    <button type="button" className={classe} onClick={() => document.querySelector('[role="radiogroup"][aria-label="Forma de pagamento"]')?.scrollIntoView({ behavior: "smooth", block: "center" })}>Escolha o pagamento</button>
  );

  const statusLoja = agora ? getUnitOpenStatus(unidade, agora) : null;
  const aberta = statusLoja ? statusLoja.isOpen : null;

  const mensagem = mensagemReserva(unidade.shortName, estado.itens, { modo, nome, bairro, rua, pagamento, taxaEntregaCentavos: taxaEntrega, receita: receita ? "foto" : "loja", codigo: codigoPedido, trocoCentavos });
  const href = buildWhatsAppUrl(unidade, mensagem, { campaign: "reserva", content: `reserva_${unidade.id}` });

  return (
    <div className="fluxo-reserva" data-clarity-mask="true">
      <div className="cesta-faixa">
        <a className="cesta-logo" href="/" aria-label="União Farma Drogaria e Perfumaria: página inicial"><MarcaUniao /></a>
        <ol className="cesta-passos" role="img" aria-label={`Passo ${passo} de 3`}>
          {[{ n: 1, r: "Itens", i: <IconCestaArte size={28} /> }, { n: 2, r: "Receber", i: <IconCaminhaoArte size={36} /> }, { n: 3, r: "Enviar", i: <IconFinalizarArte size={40} className="cesta-passo-selo" /> }].map((e) => (
            <li key={e.n} className={e.n <= passo ? "is-on" : ""}><span aria-hidden="true">{e.i}</span><em>{e.r}</em></li>
          ))}
        </ol>
        <div className="cesta-contato">
          <a href={`https://wa.me/${PUBLIC_UNITS[0].whatsappDigits}`} aria-label="Falar com a União Farma no WhatsApp"><IconWhats size={22} oficial /><span>WhatsApp<strong>{PUBLIC_UNITS.find((u) => u.id === "nacoes")?.whatsapp}</strong></span></a>
        </div>
      </div>
      <header className="fluxo-topo">
        {passo === 1 ? (
          <a className="fluxo-voltar" href="/nacoes-unidas/produtos" aria-label="Voltar para os produtos"><IconVoltar size={26} /></a>
        ) : (
          <button type="button" className="fluxo-voltar" aria-label="Voltar" onClick={() => ir((passo - 1) as Passo)}><IconVoltar size={26} /></button>
        )}
        <div className="fluxo-titulo">
          <h1 ref={tituloPasso} tabIndex={-1}>{titulo}</h1>
          <p className="fluxo-ajuda">{ajuda}</p>
        </div>
        {passo === 1 ? (
          <a className="fluxo-continuar-comprando" href="/nacoes-unidas/produtos">Continuar comprando</a>
        ) : (
          <button type="button" className="fluxo-continuar-comprando" onClick={() => ir((passo - 1) as Passo)}>Voltar</button>
        )}
      </header>

      <div className="fluxo-progresso" role="img" aria-label={`Passo ${passo} de 3`}>
        {[1, 2, 3].map((n) => <span key={n} className={n <= passo ? "is-on" : ""} />)}
      </div>
      <ol className="fluxo-progresso-rotulos" aria-hidden="true">
        {["Itens", "Receber", "Enviar"].map((r, i) => <li key={r} className={i + 1 <= passo ? "is-on" : ""}>{r}</li>)}
      </ol>

      {passo === 1 ? (
        <div className="fluxo-conteudo fluxo-conteudo-cesta">
          <div className="fluxo-coluna-itens">
            <div className="fluxo-titulo-cesta">
              <label className="fluxo-check fluxo-check-todos">
                <input
                  type="checkbox"
                  checked={todosMarcados}
                  ref={(el) => { if (el) el.indeterminate = marcados > 0 && !todosMarcados; }}
                  onChange={(e) => atualizarReserva((s) => selecionarTodos(s, e.target.checked))}
                />
                <span>Todos os produtos</span>
              </label>
              <p>{total} {total === 1 ? "item" : "itens"} na cesta · {marcados === estado.itens.length ? "todos selecionados" : `${marcados} selecionado${marcados === 1 ? "" : "s"} para o pedido`}</p>
            </div>
            {faltaram.length > 0 ? <p className="fluxo-faltaram" role="status">Não achamos hoje: {faltaram.join(", ")}. Procure na loja ou pelo WhatsApp.</p> : null}
            <div className="fluxo-tabela">
              <p className="fluxo-colunas" aria-hidden="true"><span>Produto</span><span>Preço</span><span>Quantidade</span><span>Total</span><span /></p>
              <ul className="fluxo-itens">
                {estado.itens.map((item) => {
                  const temDe = !!item.deCentavos && item.deCentavos > item.precoCentavos;
                  return (
                    <li key={item.id} className={itemAtivo(item) ? undefined : "is-fora"}>
                      <div className="cel-produto">
                        <label className="fluxo-check">
                          <input type="checkbox" aria-label={`Incluir ${item.nome}`} checked={itemAtivo(item)} onChange={(e) => atualizarReserva((s) => definirSelecao(s, item.id, e.target.checked))} />
                        </label>
                        <span className="fluxo-item-foto">{item.foto ? <img src={item.foto} alt="" width="64" height="64" /> : null}<b className="fluxo-item-qtd" aria-hidden="true">{item.qtd}</b></span>
                        <div>
                          <strong className="fluxo-item-nome">{item.nome}</strong>
                          {avisoDe(item.id)?.tipo === "acabou" ? <p className="fluxo-aviso-estoque" role="alert">Acabou na loja agora. Tire este item da cesta (a lixeira ao lado) para continuar.</p> : null}
                          {avisoDe(item.id)?.tipo === "poucas" ? <p className="fluxo-aviso-estoque" role="status">Só restam {avisoDe(item.id)?.restam} na loja.</p> : null}
                        </div>
                      </div>
                      <div className="cel-preco">
                        {temDe ? <span className="fluxo-item-tag">↓ {Math.round((1 - item.precoCentavos / item.deCentavos!) * 100)}%</span> : null}
                        {temDe ? <s className="fluxo-item-de">{formatarCentavos(item.deCentavos!)}</s> : null}
                        <b>{formatarCentavos(precoUnitarioReserva(item))}</b>
                      </div>
                      <div className="cel-qtd">
                        <div className="reservar-contador fluxo-contador" role="group" aria-label={`Quantidade de ${item.nome}`}>
                          <button type="button" className={item.qtd > 1 ? undefined : "fluxo-menos-remove"} aria-label={item.qtd > 1 ? `Diminuir ${item.nome}` : `Remover ${nomePedidoItem(item)} da cesta`} onClick={() => atualizarReserva((s) => definirQtd(s, item.id, item.qtd - 1))}>{item.qtd > 1 ? <IconMenos size={18} /> : <IconLixeira size={18} />}</button>
                          <output aria-live="polite">{item.qtd}</output>
                          <button type="button" aria-label={`Aumentar ${item.nome}`} disabled={item.qtd >= tetoDoItem(item)} title={item.max && item.qtd >= item.max ? `Só restam ${item.max}` : undefined} onClick={() => atualizarReserva((s) => definirQtd(s, item.id, item.qtd + 1))}><IconMais size={18} /></button>
                        </div>
                      </div>
                      <div className="cel-total">
                        {temDe ? <s className="fluxo-item-de">{formatarCentavos(item.deCentavos! * item.qtd)}</s> : null}
                        <b>{formatarCentavos(precoUnitarioReserva(item) * item.qtd)}</b>
                      </div>
                      <div className="cel-remover">
                        <button type="button" className="fluxo-lixeira" aria-label={`Remover ${nomePedidoItem(item)} da cesta`} onClick={() => atualizarReserva((s) => definirQtd(s, item.id, 0))}><IconLixeira size={20} /></button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <CestaSugestoes itens={estado.itens} max={4} variante="pagina" />

            <div className="fluxo-links">
              <button type="button" className="fluxo-link-quieto" onClick={() => atualizarReserva(limpar)}>Esvaziar minha cesta</button>
              <a className="fluxo-link-quieto" href="/nacoes-unidas/produtos">Adicionar mais itens</a>
            </div>
          </div>

          <aside className="fluxo-coluna-resumo">
            <section className="fluxo-resumo" aria-label="Resumo da cesta">
              <p className="fluxo-resumo-titulo">Resumo da sua cesta</p>
              <p><span>Subtotal</span><span>{descontos > 0 ? subtotalTabela : subtotal}</span></p>
              {descontos > 0 ? <p className="fluxo-resumo-desconto"><span>Descontos</span><span>- {formatarCentavos(descontos)}</span></p> : null}
              <p><span>{retirar ? "Retirada na loja" : "Taxa de entrega"}</span><span>{formatarCentavos(taxaEntrega)}</span></p>
              <p className="fluxo-resumo-total"><strong>Total estimado</strong><strong>{totalComTaxa}</strong></p>
              <AvaliacoesCesta variante="resumo" />
              <button type="button" className="fluxo-botao fluxo-botao-resumo" disabled={marcados === 0} onClick={() => ir(2)}>Continuar: entrega ou retirada</button>
            </section>
          </aside>

          <div className="fluxo-vitrine"><DestaquesSemana titulo="Aproveite também" verTodas={false} source="reserva_vitrine" /></div>

          <div className="fluxo-rodape fluxo-rodape-total">
            <p className="fluxo-barra-total"><span>Total estimado</span><strong>{totalComTaxa}</strong></p>
            <button type="button" className="fluxo-botao" disabled={marcados === 0} onClick={() => ir(2)}>Continuar: entrega ou retirada</button>
          </div>
        </div>
      ) : null}

      {passo === 2 ? (
        <div className="fluxo-conteudo fluxo-conteudo-cesta fluxo-entrega">
          <div className="fluxo-coluna-itens">
            <section className="entrega-endereco" aria-label="Dados da entrega">
              {mostrarForm ? (
                <div className="entrega-form">
                  <label className="fluxo-campo">
                    <span>Seu nome</span>
                    <input value={nome} onChange={(e) => setNome(e.target.value)} placeholder={retirar ? "Nome para a retirada" : "Nome completo"} autoComplete="name" autoCapitalize="words" enterKeyHint="done" aria-invalid={tentou && !nomeOk} />
                  </label>
                  {!retirar ? (
                    <>
                      <label className="fluxo-campo">
                        <span>Bairro</span>
                        <select value={bairro} onChange={(e) => { setBairro(e.target.value); trackEvent("delivery_check", { source: "reserva", covered: lojaDoBairro(PUBLIC_UNITS, e.target.value) !== null }); }} aria-invalid={tentou && !unidadeEntrega}>
                          <option value="">Selecione</option>
                          {BAIRROS.map((b) => <option key={b.bairro} value={b.bairro}>{b.bairro} · {formatarCentavos(taxaDoBairro(b.bairro) ?? 0)}</option>)}
                        </select>
                      </label>
                      <label className="fluxo-campo">
                        <span>Rua e número</span>
                        <input value={rua} onChange={(e) => setRua(e.target.value)} placeholder="Ex.: Rua Inglaterra, 100" autoComplete="street-address" autoCapitalize="words" enterKeyHint="done" aria-invalid={tentou && rua.trim().length < 3} />
                      </label>
                      <label className="fluxo-campo">
                        <span>Celular para o entregador falar com você</span>
                        <input
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          placeholder="(31) 9 0000-0000"
                          maxLength={20}
                          value={celularAviso}
                          aria-invalid={avisoInvalido || celularFaltando}
                          aria-describedby="celular-entrega-ajuda"
                          onChange={(e) => setCelularAviso(e.target.value)}
                        />
                        <small id="celular-entrega-ajuda">{avisoInvalido || celularFaltando ? "Informe o número com DDD, por exemplo (31) 9 0000-0000. É obrigatório para enviar o pedido." : "Usamos só para esta entrega, sem propaganda. O número é apagado quando o pedido é concluído (no máximo em 90 dias)."}</small>
                      </label>
                    </>
                  ) : null}
                  {tentou && !valido ? <p className="fluxo-erro" role="alert">{retirar ? "Informe o nome de quem vai retirar." : "Preencha o nome, escolha o bairro da lista e informe a rua com número."}</p> : null}
                  {celularFaltando && valido ? <p className="fluxo-erro" role="alert">Falta o celular com DDD para enviar o pedido.</p> : null}
                  <button type="button" className="entrega-btn" onClick={salvar}>{retirar ? "Confirmar nome" : "Confirmar endereço"}</button>
                </div>
              ) : (
                <div className="entrega-end">
                  <div className="entrega-end-texto">
                    <strong>{nome.trim()}</strong>
                    {!retirar ? <span>{rua.trim()}</span> : null}
                    <span>{retirar ? `Retirada grátis na União Farma ${unidade.shortName} (${unidade.street})` : `${bairro}, Sabará - MG`}</span>
                  </div>
                  <button type="button" className="entrega-btn entrega-btn-alterar" onClick={() => setEditando(true)}>Alterar</button>
                </div>
              )}
            </section>

            <p className="entrega-titulo" role="heading" aria-level={2}>Retire ou receba sua compra</p>
            <div className="entrega-pacote">
              <p className="entrega-topbar"><IconSacola size={20} /><span>Vendido e entregue por <strong>União Farma</strong></span></p>
              <div className="entrega-miolo">
                {tabelaItens}

                <p className="entrega-opcoes-titulo" role="heading" aria-level={3}>Selecione uma opção</p>
                <div role="radiogroup" aria-label="Selecione uma opção">
                  <label className={retirar ? "entrega-opcao is-on" : "entrega-opcao"}>
                    <input type="radio" name="forma" checked={retirar} onChange={() => atualizarReserva((s) => ({ ...s, modo: "retirar" }))} />
                    <span className="entrega-tipo">Retirar na loja</span>
                    <span className="entrega-preco entrega-preco-gratis">Grátis</span>
                  </label>
                  {retirar ? (
                    <div className="entrega-lojas" role="radiogroup" aria-label="Escolha a loja">
                      {PUBLIC_UNITS.filter((u) => u.id === "nacoes").map((u) => (
                        // Com uma loja só não há o que escolher: mostra o endereço, sem botão de seleção.
                        <label key={u.id} className={lojaId === u.id ? "entrega-loja is-on" : "entrega-loja"}>
                          {PUBLIC_UNITS.length > 1 ? <input type="radio" name="loja" checked={lojaId === u.id} onChange={() => setLojaId(u.id)} /> : null}
                          <span className="entrega-loja-corpo">
                            <strong>{u.shortName}</strong>
                            <span>{u.address}</span>
                            <UnitStatusBadge unit={u} />
                          </span>
                        </label>
                      ))}
                    </div>
                  ) : null}
                  {retirar ? (
                      <label className="fluxo-campo entrega-aviso-pronto">
                        <span>{TEXTO_AVISO_RETIRADA}</span>
                        <input
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          placeholder="(31) 9 0000-0000"
                          maxLength={20}
                          value={celularAviso}
                          aria-invalid={avisoInvalido || celularFaltando}
                          aria-describedby="aviso-pronto-ajuda"
                          onChange={(e) => setCelularAviso(e.target.value)}
                        />
                        <small id="aviso-pronto-ajuda">{avisoInvalido || celularFaltando ? "Informe o número com DDD, por exemplo (31) 9 0000-0000. É obrigatório para enviar o pedido." : AJUDA_AVISO_RETIRADA}</small>
                      </label>
                  ) : null}
                  <label className={retirar ? "entrega-opcao" : "entrega-opcao is-on"}>
                    <input type="radio" name="forma" checked={!retirar} onChange={() => atualizarReserva((s) => ({ ...s, modo: "casa" }))} />
                    <span className="entrega-tipo">Entrega no seu bairro</span>
                    <span className="entrega-preco">{taxaDoLocal !== null ? formatarCentavos(taxaDoLocal) : `a partir de ${formatarCentavos(TAXA_ENTREGA_CENTAVOS)}`}</span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          <aside className="fluxo-coluna-resumo">
            <section className="fluxo-resumo" aria-label="Resumo da cesta">
              <p className="fluxo-resumo-titulo">Resumo da sua cesta</p>
              <p><span>Subtotal</span><span>{descontos > 0 ? subtotalTabela : subtotal}</span></p>
              {descontos > 0 ? <p className="fluxo-resumo-desconto"><span>Descontos</span><span>- {formatarCentavos(descontos)}</span></p> : null}
              <p><span>{retirar ? "Retirada na loja" : "Taxa de entrega"}</span><span>{formatarCentavos(taxaEntrega)}</span></p>
              <p className="fluxo-resumo-total"><strong>Total estimado</strong><strong>{totalComTaxa}</strong></p>
              <button type="button" className="fluxo-botao fluxo-botao-resumo" onClick={revisar}>Revisar pedido</button>
            </section>
          </aside>

          <div className="fluxo-rodape fluxo-rodape-total">
            <p className="fluxo-barra-total"><span>Total estimado</span><strong>{totalComTaxa}</strong></p>
            <button type="button" className="fluxo-botao" onClick={revisar}>Revisar pedido</button>
          </div>
        </div>
      ) : null}

      {passo === 3 ? (
        <div className="fluxo-conteudo fluxo-conteudo-cesta fluxo-pagamento">
          <div className="fluxo-coluna-itens">
            {aberta === false ? (
              <p className="fluxo-fechada" role="note">
                A loja está fechada agora ({statusLoja?.label.replace(/^Fechado · /, "").replace(/^[A-ZÀ-Ú]/, (c) => c.toLowerCase())}). Pode enviar o pedido mesmo assim: a loja responde quando abrir.
              </p>
            ) : null}
            {/* Em pedidos com controlado, o lembrete orienta anexar a foto da receita na conversa. */}
            {enviado && receita ? (
              <section className="fluxo-enviado" role="status" aria-live="polite">
                <p>
                  <strong>Receita:</strong> na conversa, toque no clipe (📎) e anexe a foto da receita, que está na sua galeria ou câmera.
                  {podeCompartilhar(receita.arquivo) ? (
                    <>
                      {" "}Ou <button type="button" className="fluxo-link" onClick={() => { void navigator.share({ files: [receita.arquivo], title: "Receita" }).catch(() => undefined); }}>compartilhe a foto agora</button> e escolha a conversa da loja.
                    </>
                  ) : null}
                </p>
              </section>
            ) : null}
            <section className="entrega-endereco" aria-label="Dados do pedido">
              <div className="entrega-end">
                <div className="entrega-end-texto">
                  <strong>{nome.trim()}</strong>
                  {!retirar ? <span>{rua.trim()}</span> : null}
                  <span>{retirar ? `Retirada grátis na União Farma ${unidade.shortName} (${unidade.street})` : `${bairro}, Sabará - MG`}</span>
                </div>
                <button type="button" className="entrega-btn entrega-btn-alterar" onClick={() => { setEditando(true); ir(2); }}>Alterar</button>
              </div>
            </section>

            <p className="entrega-titulo" role="heading" aria-level={2}>Revise seu pedido</p>
            <div className="entrega-pacote">
              <p className="entrega-topbar"><IconSacola size={20} /><span>Vendido e entregue por <strong>União Farma</strong></span></p>
              <div className="entrega-miolo">
                {tabelaItens}

                <p className="entrega-opcoes-titulo" role="heading" aria-level={3}>Forma de pagamento</p>
                <div role="radiogroup" aria-label="Forma de pagamento">
                  {FORMAS_PAGAMENTO.map((forma) => (
                    <label key={forma} className={pagamento === forma ? "entrega-opcao entrega-opcao-simples is-on" : "entrega-opcao entrega-opcao-simples"}>
                      <input type="radio" name="pagamento" checked={pagamento === forma} onChange={() => setPagamento(forma)} />
                      <span className="entrega-tipo">{forma}</span>
                    </label>
                  ))}
                </div>
                {perguntaTroco ? (
                  <fieldset className="fluxo-troco">
                    <legend>Precisa de troco?</legend>
                    <label className="entrega-opcao entrega-opcao-simples">
                      <input type="radio" name="troco" checked={troco === "sem"} onChange={() => setTroco("sem")} />
                      <span className="entrega-tipo">Não preciso de troco</span>
                    </label>
                    <label className="entrega-opcao entrega-opcao-simples">
                      <input type="radio" name="troco" checked={troco === "para"} onChange={() => setTroco("para")} />
                      <span className="entrega-tipo">Preciso de troco</span>
                    </label>
                    {troco === "para" ? (
                      <label className="fluxo-campo fluxo-troco-valor">
                        <span>Troco para quanto? (valor da nota)</span>
                        <input
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="Ex.: 100"
                          value={trocoTexto}
                          maxLength={9}
                          aria-invalid={trocoTexto.trim() !== "" && valorTroco === null}
                          aria-describedby="troco-ajuda"
                          onChange={(e) => setTrocoTexto(e.target.value)}
                        />
                        <small id="troco-ajuda" role="status">
                          {trocoTexto.trim() !== "" && valorTroco === null ? `O valor precisa ser maior que o total (${totalComTaxa}).` : `Total do pedido: ${totalComTaxa}.`}
                        </small>
                      </label>
                    ) : null}
                  </fieldset>
                ) : null}

                <div className="fluxo-lembrete">
                  <label className="fluxo-lembrete-caixa">
                    <input type="checkbox" checked={querLembrete} onChange={(e) => setQuerLembrete(e.target.checked)} />
                    <span>{TEXTO_CONSENTIMENTO}</span>
                  </label>
                  <label className="fluxo-lembrete-caixa">
                    <input type="checkbox" checked={querAvisoCesta} onChange={(e) => setQuerAvisoCesta(e.target.checked)} />
                    <span>{TEXTO_CONSENTIMENTO_CESTA}</span>
                  </label>
                  <label className="fluxo-lembrete-caixa">
                    <input type="checkbox" checked={querAvaliacao} onChange={(e) => setQuerAvaliacao(e.target.checked)} />
                    <span>{TEXTO_CONSENTIMENTO_AVALIACAO}</span>
                  </label>
                  {querLembrete || querAvisoCesta || querAvaliacao ? (
                    <label className="fluxo-campo fluxo-lembrete-celular">
                      <span>Seu WhatsApp com DDD</span>
                      <input
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel-national"
                        placeholder="(31) 9 0000-0000"
                        maxLength={20}
                        value={celularLembrete}
                        aria-invalid={celularLembrete.trim() !== "" && !celularOk}
                        aria-describedby="lembrete-ajuda"
                        onChange={(e) => setCelularLembrete(e.target.value)}
                      />
                      <small id="lembrete-ajuda">Só com a caixa marcada. A equipe envia a mensagem, nada sai sozinho. Para parar, responda SAIR. O aviso da cesta e o pedido de avaliação somem em 7 dias; o lembrete de repor, em 90 (veja a <a href="/privacidade">privacidade</a>).</small>
                    </label>
                  ) : null}
                </div>
              </div>
            </div>

            <p className="entrega-titulo" role="heading" aria-level={2}>Prévia da mensagem</p>
            <div className="entrega-pacote">
              <div className="entrega-miolo">
                <p className="fluxo-destino">Vai para o WhatsApp da União Farma {unidade.shortName}: <strong>{unidade.whatsapp}</strong></p>
                <div className="fluxo-bolha">
                  <pre>{mensagem.split("\n").map((linha, i) => (<Fragment key={i}>{i > 0 ? "\n" : null}{linha.split(/(\*[^*]+\*)/).map((parte, j) => (/^\*[^*]+\*$/.test(parte) ? <strong key={j}>{parte.slice(1, -1)}</strong> : parte))}</Fragment>))}</pre>
                  <time>agora</time>
                </div>
              </div>
            </div>
            <div className="fluxo-links">
              <button type="button" className="fluxo-link-quieto" onClick={() => ir(1)}>Editar minha cesta</button>
            </div>
          </div>

          <aside className="fluxo-coluna-resumo">
            <section className="fluxo-resumo" aria-label="Resumo da cesta">
              <p className="fluxo-resumo-titulo">Resumo da sua cesta</p>
              <p><span>Subtotal</span><span>{descontos > 0 ? subtotalTabela : subtotal}</span></p>
              {descontos > 0 ? <p className="fluxo-resumo-desconto"><span>Descontos</span><span>- {formatarCentavos(descontos)}</span></p> : null}
              <p><span>{retirar ? "Retirada na loja" : "Taxa de entrega"}</span><span>{formatarCentavos(taxaEntrega)}</span></p>
              <p className="fluxo-resumo-total"><strong>Total estimado</strong><strong>{totalComTaxa}</strong></p>
              <AvaliacoesCesta variante="resumo" />
              <div className="fluxo-envio">
                {/* Fica só no resumo (rola com a página). Na barra fixa do celular ocuparia um terço da tela. */}
                {enviarWhats("fluxo-botao fluxo-botao-resumo")}
                <p className="fluxo-aviso-dados">{AVISO_DADOS_CLIENTE}</p>
                <PosCliqueWhats />
                <LinhasConfianca variante="ticks" />
              </div>
            </section>
          </aside>

          <div className="fluxo-rodape fluxo-rodape-total fluxo-rodape-confianca">
            <p className="fluxo-barra-total"><span>Total estimado</span><strong>{totalComTaxa}</strong></p>
            <div className="fluxo-envio">
              {enviarWhats("fluxo-botao")}
              <LinhasConfianca variante="ticks" />
            </div>
          </div>
        </div>
      ) : null}
      {avisoReceita ? (
        <div className="fluxo-aviso-receita-modal" role="alertdialog" aria-modal="true" aria-label="Envie a foto da receita do medicamento controlado">
          <div className="fluxo-aviso-receita-card">
            <strong>Envie a foto da receita do medicamento controlado</strong>
            <p>Sua cesta tem medicamento controlado. No WhatsApp, toque no clipe (📎) e envie a foto da receita junto com o pedido. A loja confere antes de separar.</p>
            <button type="button" onClick={confirmarEnvio}>Entendi, ir para o WhatsApp</button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
