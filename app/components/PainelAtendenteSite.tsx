"use client";

import { useEffect, useState } from "react";
import { formatarWhatsApp } from "../atendente-aviso-dados";
import "./painel-atendente.css";

type Aviso = {
  id: number;
  produto: string;
  slug: string | null;
  nome: string | null;
  whatsapp: string | null;
  criado_em: string;
  consentido_em: string | null;
};

type Tema = { tema: string; rotulo: string; n: number };

type Dados = { ok: boolean; avisos: Aviso[]; temas: Tema[]; temasMes: Tema[]; tabela: boolean; erro?: string };

function dataCurta(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/**
 * Painel da equipe: avisos pendentes (a loja avisa no WhatsApp, o site não envia) e contagem de perguntas por tema, sem o texto da conversa.
 */
export default function PainelAtendenteSite() {
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [pendente, setPendente] = useState<number | null>(null);

  async function carregar() {
    try {
      const r = await fetch("/api/interno/atendente", { cache: "no-store" });
      if (r.redirected || (r.headers.get("content-type") ?? "").includes("text/html")) {
        window.location.assign("/interno/entrar?next=%2Finterno%2Fatendente");
        return;
      }
      const json = (await r.json()) as Dados;
      setDados(json);
      if (!r.ok && json.erro === "sem_banco") setErro("Sem banco neste momento. Tente de novo em instantes.");
    } catch {
      setErro("Não consegui abrir o painel agora.");
    }
  }

  useEffect(() => {
    void carregar();
  }, []);

  async function marcar(id: number, acao: "avisado" | "cancelado") {
    setPendente(id);
    try {
      const r = await fetch("/api/interno/atendente", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id, acao }),
      });
      if (r.ok) await carregar();
      else setErro("Não consegui atualizar este aviso.");
    } catch {
      setErro("Não consegui atualizar este aviso.");
    } finally {
      setPendente(null);
    }
  }

  return (
    <section className="painel-atendente">
      <h1>Atendente do site</h1>
      <p>Avisos de chegada para a equipe mandar no WhatsApp da loja, e o que as pessoas mais perguntam — só por tema, sem o texto da conversa.</p>
      {erro ? <p role="alert">{erro}</p> : null}

      <h2>Avise-me quando chegar</h2>
      {dados && !dados.tabela ? (
        <p>A tabela de avisos ainda não foi criada no banco. Nada foi aplicado em produção; isso espera a sua confirmação.</p>
      ) : null}
      {dados?.avisos?.length ? (
        <div className="painel-atendente-tabela-envolve">
          <table>
            <thead>
              <tr>
                <th>Produto</th>
                <th>Nome</th>
                <th>WhatsApp</th>
                <th>Pedido em</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {dados.avisos.map((a) => (
                <tr key={a.id}>
                  <td data-label="Produto">{a.produto}</td>
                  <td data-label="Nome">{a.nome || "—"}</td>
                  <td data-label="WhatsApp">{a.whatsapp ? formatarWhatsApp(a.whatsapp) : "—"}</td>
                  <td data-label="Pedido em">{dataCurta(a.criado_em)}</td>
                  <td data-label="Ações">
                    <button type="button" disabled={pendente === a.id} onClick={() => void marcar(a.id, "avisado")}>
                      Já avisei
                    </button>
                    <button type="button" disabled={pendente === a.id} onClick={() => void marcar(a.id, "cancelado")}>
                      Cancelar aviso
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : dados ? (
        <p>Nenhum aviso pendente.</p>
      ) : (
        <p>Carregando…</p>
      )}
      <p className="painel-atendente-nota">O site não envia WhatsApp sozinho e não abre conversa. A equipe fala com o cliente pelo WhatsApp da loja.</p>

      <h2>O que perguntam</h2>
      <p>Contagem dos últimos 7 dias, sem guardar a frase digitada nem dado pessoal.</p>
      {dados?.temas?.length ? (
        <ol className="painel-atendente-temas">
          {dados.temas.map((t) => (
            <li key={t.tema}>
              <span>{t.rotulo}</span>
              <strong>{t.n}</strong>
            </li>
          ))}
        </ol>
      ) : (
        <p>Ainda não há contagem desta semana.</p>
      )}
      {dados?.temasMes?.length ? (
        <>
          <h3>Últimos 30 dias</h3>
          <ol className="painel-atendente-temas">
            {dados.temasMes.map((t) => (
              <li key={`mes-${t.tema}`}>
                <span>{t.rotulo}</span>
                <strong>{t.n}</strong>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </section>
  );
}
