"use client";

import { useCallback, useEffect, useState } from "react";
import {
  agruparParadasPorBairro,
  linkWhatsappMotoboy,
  resumoAcertoLote,
  type FormaCobranca,
  type LoteMotoboy,
  type Motoboy,
  type ParadaLote,
} from "../motoboy-proprio";

const reais = (centavos: number) =>
  (centavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const dataHora = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(
    new Date(iso),
  );

const parseReaisCentavos = (valor: string): number => {
  const limpo = valor.replace(/[^\d,.]/g, "").replace(",", ".");
  const num = Number(limpo);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 100) : 0;
};

type ParadaRascunho = {
  codigo: string;
  cliente: string;
  endereco: string;
  bairro: string;
  formaCobranca: FormaCobranca;
  valorReais: string;
  trocoReais: string;
};

const NOVA_PARADA = (): ParadaRascunho => ({
  codigo: "",
  cliente: "",
  endereco: "",
  bairro: "",
  formaCobranca: "pago",
  valorReais: "",
  trocoReais: "",
});

async function chamarApi(corpo?: Record<string, unknown>) {
  const resposta = await fetch("/api/interno/motoboys", {
    method: corpo ? "POST" : "GET",
    cache: "no-store",
    ...(corpo ? { headers: { "content-type": "application/json" }, body: JSON.stringify(corpo) } : {}),
  });
  if (resposta.redirected || (resposta.headers.get("content-type") ?? "").includes("text/html")) {
    window.location.assign(`/interno/entrar?next=${encodeURIComponent("/interno/entregas")}`);
    throw new Error("Sessão expirada.");
  }
  const dados = (await resposta.json()) as { ok?: boolean; mensagem?: string; motoboys?: Motoboy[]; lotes?: LoteMotoboy[] };
  if (!resposta.ok || !dados.ok) throw new Error(dados.mensagem ?? "Falha ao comunicar com o servidor.");
  return dados;
}

export default function PainelMotoboyProprio() {
  const [motoboys, setMotoboys] = useState<Motoboy[]>([]);
  const [lotes, setLotes] = useState<LoteMotoboy[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");

  // Cadastro rápido de motoboy
  const [novoNome, setNovoNome] = useState("");
  const [novoTelefone, setNovoTelefone] = useState("");
  const [novaPlaca, setNovaPlaca] = useState("");

  // Montagem de lote
  const [motoboyId, setMotoboyId] = useState("");
  const [bairroGrupo, setBairroGrupo] = useState("Nações Unidas");
  const [paradas, setParadas] = useState<ParadaRascunho[]>([NOVA_PARADA()]);
  const [obsAcerto, setObsAcerto] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    try {
      const dados = await chamarApi();
      const lista = dados.motoboys ?? [];
      setMotoboys(lista);
      setLotes(dados.lotes ?? []);
      setMotoboyId((atual) => atual || lista.find((m) => m.ativo)?.id || "");
      setErro("");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível carregar os motoboys.");
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  async function executar(fn: () => Promise<void>) {
    setOcupado(true);
    setErro("");
    setAviso("");
    try {
      await fn();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Erro ao processar.");
    } finally {
      setOcupado(false);
    }
  }

  const salvarMotoboy = (ev: React.FormEvent) => {
    ev.preventDefault();
    void executar(async () => {
      const dados = await chamarApi({
        acao: "salvar_motoboy",
        nome: novoNome,
        telefone: novoTelefone,
        placa: novaPlaca,
        ativo: true,
      });
      setMotoboys(dados.motoboys ?? []);
      setLotes(dados.lotes ?? []);
      setNovoNome("");
      setNovoTelefone("");
      setNovaPlaca("");
      setAviso("Motoboy cadastrado.");
    });
  };

  const alternarAtivo = (m: Motoboy) =>
    executar(async () => {
      const dados = await chamarApi({
        acao: "salvar_motoboy",
        id: m.id,
        nome: m.nome,
        telefone: m.telefone,
        placa: m.placa,
        ativo: !m.ativo,
      });
      setMotoboys(dados.motoboys ?? []);
      setAviso(m.ativo ? `${m.nome} pausado.` : `${m.nome} reativado.`);
    });

  const paradasPreview: ParadaLote[] = paradas.map((p) => ({
    codigo: p.codigo,
    cliente: p.cliente,
    endereco: p.endereco,
    bairro: p.bairro || bairroGrupo,
    formaCobranca: p.formaCobranca,
    valorCobrarCentavos: p.formaCobranca === "pago" ? 0 : parseReaisCentavos(p.valorReais),
    trocoParaCentavos: p.formaCobranca === "dinheiro" ? parseReaisCentavos(p.trocoReais) : 0,
    entregue: false,
  }));
  const resumoPreview = resumoAcertoLote(paradasPreview);
  const gruposPreview = agruparParadasPorBairro(paradasPreview);

  const criarLote = (ev: React.FormEvent) => {
    ev.preventDefault();
    void executar(async () => {
      const dados = await chamarApi({
        acao: "criar_lote",
        motoboyId,
        bairroGrupo,
        paradas: paradasPreview,
      });
      setMotoboys(dados.motoboys ?? []);
      setLotes(dados.lotes ?? []);
      setParadas([NOVA_PARADA()]);
      setAviso("Lote de entrega criado e pronto para saída.");
    });
  };

  const alternarParada = (loteId: string, indice: number, entregue: boolean) =>
    executar(async () => {
      const dados = await chamarApi({ acao: "atualizar_parada", loteId, indice, entregue });
      setLotes(dados.lotes ?? []);
    });

  const fecharLote = (loteId: string, status: "concluido" | "cancelado") =>
    executar(async () => {
      const dados = await chamarApi({
        acao: "fechar_lote",
        loteId,
        status,
        acertado: status === "concluido",
        observacaoAcerto: obsAcerto[loteId] ?? "",
      });
      setLotes(dados.lotes ?? []);
      setAviso(status === "concluido" ? "Acerto confirmado e lote encerrado." : "Lote cancelado.");
    });

  const motoboysAtivos = motoboys.filter((m) => m.ativo);
  const telPorId = new Map(motoboys.map((m) => [m.id, m.telefone]));

  return (
    <div className="motoboy-painel">
      {erro ? <p className="entregas-erro" role="alert">{erro}</p> : null}
      {aviso ? <p className="entregas-aviso" role="status">{aviso}</p> : null}

      <details className="entregas-taxas-painel">
        <summary>Motoboys da loja ({motoboysAtivos.length} ativos de {motoboys.length})</summary>
        <form className="motoboy-cadastro-form" onSubmit={salvarMotoboy}>
          <input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} placeholder="Nome do motoboy" required minLength={2} />
          <input value={novoTelefone} onChange={(e) => setNovoTelefone(e.target.value)} placeholder="WhatsApp (31) 99999-9999" required />
          <input value={novaPlaca} onChange={(e) => setNovaPlaca(e.target.value)} placeholder="Placa (opcional)" maxLength={12} />
          <button type="submit" className="entregas-botao entregas-botao-forte" disabled={ocupado}>Cadastrar motoboy</button>
        </form>
        {motoboys.length > 0 ? (
          <ul className="motoboy-lista-cad">
            {motoboys.map((m) => (
              <li key={m.id}>
                <span>
                  <strong>{m.nome}</strong> · {m.telefone}{m.placa ? ` · ${m.placa}` : ""} ({m.ativo ? "Ativo" : "Pausado"})
                </span>
                <button type="button" className="entregas-botao entregas-botao-claro" disabled={ocupado} onClick={() => void alternarAtivo(m)}>
                  {m.ativo ? "Pausar" : "Ativar"}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </details>

      <div className="entregas-grade">
        <section className="entregas-cartao" aria-labelledby="lote-novo-titulo">
          <h2 id="lote-novo-titulo">Montar lote por bairro</h2>
          <form className="entregas-form" onSubmit={criarLote}>
            <label>
              <span>Motoboy</span>
              <select value={motoboyId} onChange={(e) => setMotoboyId(e.target.value)} required>
                <option value="">Selecione…</option>
                {motoboysAtivos.map((m) => (
                  <option key={m.id} value={m.id}>{m.nome}{m.placa ? ` (${m.placa})` : ""}</option>
                ))}
              </select>
            </label>
            <label>
              <span>Bairro / região principal</span>
              <input value={bairroGrupo} onChange={(e) => setBairroGrupo(e.target.value)} placeholder="Ex.: Nações Unidas / Itacolomi" required />
            </label>

            <div className="motoboy-paradas-edicao">
              {paradas.map((parada, idx) => (
                <fieldset key={idx} className="motoboy-parada-box">
                  <legend>Parada {idx + 1}</legend>
                  <div className="motoboy-parada-grid">
                    <input value={parada.codigo} onChange={(e) => setParadas((xs) => xs.map((x, i) => (i === idx ? { ...x, codigo: e.target.value } : x)))} placeholder="Código # (ex.: A1B2)" />
                    <input value={parada.cliente} onChange={(e) => setParadas((xs) => xs.map((x, i) => (i === idx ? { ...x, cliente: e.target.value } : x)))} placeholder="Nome do cliente" />
                    <input value={parada.endereco} onChange={(e) => setParadas((xs) => xs.map((x, i) => (i === idx ? { ...x, endereco: e.target.value } : x)))} placeholder="Rua e número" required />
                    <input value={parada.bairro} onChange={(e) => setParadas((xs) => xs.map((x, i) => (i === idx ? { ...x, bairro: e.target.value } : x)))} placeholder={`Bairro (padrão: ${bairroGrupo})`} />
                    <select value={parada.formaCobranca} onChange={(e) => setParadas((xs) => xs.map((x, i) => (i === idx ? { ...x, formaCobranca: e.target.value as FormaCobranca } : x)))}>
                      <option value="pago">Já pago (Pix/Site)</option>
                      <option value="maquininha">Cobrar na maquininha</option>
                      <option value="dinheiro">Cobrar em dinheiro</option>
                      <option value="pix_entrega">Pix na entrega</option>
                    </select>
                    {parada.formaCobranca !== "pago" ? (
                      <input value={parada.valorReais} inputMode="decimal" onChange={(e) => setParadas((xs) => xs.map((x, i) => (i === idx ? { ...x, valorReais: e.target.value } : x)))} placeholder="Valor a cobrar (R$)" />
                    ) : null}
                    {parada.formaCobranca === "dinheiro" ? (
                      <input value={parada.trocoReais} inputMode="decimal" onChange={(e) => setParadas((xs) => xs.map((x, i) => (i === idx ? { ...x, trocoReais: e.target.value } : x)))} placeholder="Troco para (R$)" />
                    ) : null}
                  </div>
                  {paradas.length > 1 ? (
                    <button type="button" className="entregas-link" onClick={() => setParadas((xs) => xs.filter((_, i) => i !== idx))}>Remover parada</button>
                  ) : null}
                </fieldset>
              ))}
              {paradas.length < 15 ? (
                <button type="button" className="entregas-botao entregas-botao-claro" onClick={() => setParadas((xs) => [...xs, NOVA_PARADA()])}>+ Adicionar parada ao lote</button>
              ) : null}
            </div>

            <div className="entregas-resumo-frete">
              <span><strong>Maquininha:</strong> {resumoPreview.precisaMaquininha ? `SIM (${reais(resumoPreview.cobrarMaquininhaCentavos)})` : "Não"}</span>
              <span><strong>Dinheiro:</strong> {reais(resumoPreview.cobrarDinheiroCentavos)}</span>
              <span><strong>Troco a levar:</strong> {reais(resumoPreview.levarTrocoCentavos)}</span>
              <span><strong>Bairros:</strong> {gruposPreview.map((g) => `${g.bairro} (${g.quantidade})`).join(", ")}</span>
            </div>

            <button type="submit" className="entregas-botao entregas-botao-forte" disabled={ocupado || !motoboyId}>
              {ocupado ? "Salvando…" : "Criar lote e liberar saída"}
            </button>
          </form>
        </section>

        <section className="entregas-cartao" aria-labelledby="lotes-lista-titulo">
          <div className="entregas-lista-topo">
            <h2 id="lotes-lista-titulo">Lotes e acerto de caixa</h2>
            <button type="button" className="entregas-link" onClick={() => void carregar()} disabled={ocupado}>Recarregar</button>
          </div>
          {carregando ? <p className="entregas-vazio">Carregando…</p> : lotes.length === 0 ? (
            <p className="entregas-vazio">Nenhum lote criado ainda.</p>
          ) : (
            <ul className="entregas-lista">
              {lotes.map((lote) => {
                const resumo = resumoAcertoLote(lote.paradas);
                const tel = telPorId.get(lote.motoboyId) ?? null;
                return (
                  <li key={lote.id} className="entregas-item">
                    <header>
                      <div>
                        <strong>{lote.motoboyNome} · {lote.bairroGrupo}</strong>
                        <time dateTime={lote.saidaEm}>Saída: {dataHora(lote.saidaEm)}{lote.retornoEm ? ` · Volta: ${dataHora(lote.retornoEm)}` : ""}</time>
                      </div>
                      <span className="entregas-etiquetas">
                        <span className="entregas-status">{lote.status === "em_rota" ? `Em rota (${resumo.entregues}/${resumo.totalParadas})` : lote.status === "concluido" ? (lote.acertado ? "Acertado ✓" : "Concluído") : "Cancelado"}</span>
                      </span>
                    </header>

                    <div className="entregas-resumo-frete">
                      <span><strong>Maquininha:</strong> {reais(resumo.cobrarMaquininhaCentavos)}</span>
                      <span><strong>Dinheiro:</strong> {reais(resumo.cobrarDinheiroCentavos)}</span>
                      <span><strong>Pix:</strong> {reais(resumo.cobrarPixCentavos)}</span>
                      <span><strong>Troco levado:</strong> {reais(resumo.levarTrocoCentavos)}</span>
                    </div>

                    <ul className="motoboy-paradas-check">
                      {lote.paradas.map((p, i) => (
                        <li key={i}>
                          <label>
                            <input
                              type="checkbox"
                              checked={p.entregue}
                              disabled={lote.status !== "em_rota" || ocupado}
                              onChange={(e) => void alternarParada(lote.id, i, e.target.checked)}
                            />
                            <span>
                              #{p.codigo || "S/N"} · {p.cliente || "Cliente"} — {p.endereco} ({p.bairro})
                              {p.formaCobranca !== "pago" ? ` · ${p.formaCobranca === "maquininha" ? "Maquininha" : p.formaCobranca === "dinheiro" ? "Dinheiro" : "Pix"} ${reais(p.valorCobrarCentavos)}` : " · Pago"}
                            </span>
                          </label>
                        </li>
                      ))}
                    </ul>

                    <footer>
                      <a className="entregas-link" href={linkWhatsappMotoboy(tel, lote)} target="_blank" rel="noreferrer">
                        Enviar rota no WhatsApp
                      </a>
                      {lote.status === "em_rota" ? (
                        <div className="motoboy-fechamento">
                          <input
                            maxLength={200}
                            placeholder="Obs. do acerto (ex.: tudo conferido no caixa)"
                            value={obsAcerto[lote.id] ?? ""}
                            onChange={(e) => setObsAcerto((prev) => ({ ...prev, [lote.id]: e.target.value }))}
                          />
                          <button type="button" className="entregas-botao entregas-botao-forte" disabled={ocupado} onClick={() => void fecharLote(lote.id, "concluido")}>
                            Confirmar acerto
                          </button>
                          <button type="button" className="entregas-botao entregas-botao-perigo" disabled={ocupado} onClick={() => void fecharLote(lote.id, "cancelado")}>
                            Cancelar lote
                          </button>
                        </div>
                      ) : lote.observacaoAcerto ? (
                        <small>Obs.: {lote.observacaoAcerto}</small>
                      ) : null}
                    </footer>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
