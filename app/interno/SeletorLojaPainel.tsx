"use client";

import { usePathname } from "next/navigation";
import { LOJAS_PAINEL, rotuloLojaPainel } from "./loja-painel";
import { usarLojaPainel } from "./usarLojaPainel";
import "./seletor-loja-painel.css";

/** Troca a loja do painel. Fica no topo de todas as telas internas (menos a de entrar). */
export default function SeletorLojaPainel() {
  const caminho = (usePathname() || "").replace(/\/$/, "") || "/";
  const { loja, escolher } = usarLojaPainel();

  if (caminho.startsWith("/interno/entrar")) return null;

  return (
    <div className="seletor-loja-painel" role="group" aria-label="Trocar loja do painel">
      <p className="seletor-loja-painel-titulo">Loja do painel</p>
      <div className="seletor-loja-painel-opcoes">
        {LOJAS_PAINEL.map((id) => (
          <button
            key={id}
            type="button"
            className={id === loja ? "is-ativa" : undefined}
            aria-pressed={id === loja}
            data-loja-painel={id}
            onClick={() => escolher(id)}
          >
            {rotuloLojaPainel(id)}
          </button>
        ))}
      </div>
    </div>
  );
}
