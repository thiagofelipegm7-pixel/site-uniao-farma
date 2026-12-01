"use client";

import { useEffect, useState } from "react";
import PreVendasPainel from "./PreVendasPainel";
import PainelPedidos from "./PainelPedidos";
import PainelRecompra from "./PainelRecompra";
import PainelCestasEsquecidas from "./PainelCestasEsquecidas";
import PainelAvaliacoesGoogle from "./PainelAvaliacoesGoogle";
import PainelSeparacaoFila from "./PainelSeparacaoFila";
import "./vendas-direcao.css";

type Aba = "pre-vendas" | "separacao" | "pedidos" | "recompra" | "cestas" | "avaliacoes";

const ABAS: { id: Aba; rotulo: string }[] = [
  { id: "pre-vendas", rotulo: "Pré-vendas" },
  { id: "separacao", rotulo: "Separação" },
  { id: "pedidos", rotulo: "Pedidos" },
  { id: "recompra", rotulo: "Recompra" },
  { id: "cestas", rotulo: "Cestas esquecidas" },
  { id: "avaliacoes", rotulo: "Avaliações" },
];

function abaDaUrl(): Aba {
  const a = new URLSearchParams(window.location.search).get("aba");
  return a === "separacao" || a === "pedidos" || a === "recompra" || a === "cestas" || a === "avaliacoes" ? a : "pre-vendas";
}

/** Tudo de venda numa página só: pré-vendas, pedidos, recompra, cestas esquecidas e pedidos de avaliação. A aba fica na URL (?aba=pedidos, ?aba=recompra, ?aba=cestas ou ?aba=avaliacoes). */
export default function VendasAbas() {
  const [montado, setMontado] = useState(false);
  const [aba, setAba] = useState<Aba>("pre-vendas");

  useEffect(() => {
    setMontado(true);
    const ler = () => setAba(abaDaUrl());
    ler();
    window.addEventListener("popstate", ler);
    return () => window.removeEventListener("popstate", ler);
  }, []);

  if (!montado) {
    return (
      <div className="vendas-abas">
        <p>Carregando painel de vendas…</p>
      </div>
    );
  }

  function escolher(id: Aba) {
    setAba(id);
    const url = new URL(window.location.href);
    if (id === "pre-vendas") url.searchParams.delete("aba");
    else url.searchParams.set("aba", id);
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="vendas-abas">
      <header className="vendas-abas-topo">
        <h1>Vendas</h1>
        <div role="tablist" aria-label="Tipo de venda" className="vendas-abas-lista">
          {ABAS.map((a) => (
            <button
              key={a.id}
              type="button"
              role="tab"
              id={`aba-${a.id}`}
              aria-selected={aba === a.id}
              aria-controls={`painel-${a.id}`}
              className={aba === a.id ? "vendas-aba is-ativa" : "vendas-aba"}
              onClick={() => escolher(a.id)}
            >
              {a.rotulo}
            </button>
          ))}
        </div>
      </header>
      <div role="tabpanel" id={`painel-${aba}`} aria-labelledby={`aba-${aba}`}>
        {aba === "pre-vendas" ? <PreVendasPainel nivel={2} /> : aba === "separacao" ? <PainelSeparacaoFila /> : aba === "pedidos" ? <PainelPedidos nivel={2} /> : aba === "recompra" ? <PainelRecompra nivel={2} /> : aba === "cestas" ? <PainelCestasEsquecidas nivel={2} /> : <PainelAvaliacoesGoogle nivel={2} />}
      </div>
    </div>
  );
}
