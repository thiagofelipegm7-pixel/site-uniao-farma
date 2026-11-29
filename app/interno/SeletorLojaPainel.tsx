"use client";

import { usePathname } from "next/navigation";
import { LOJAS_PAINEL, rotuloLojaPainel } from "./loja-painel";
import { usarLojaPainel } from "./usarLojaPainel";
import "./seletor-loja-painel.css";

/** Troca a loja do painel. Fica no bloco do logo, na barra lateral (e no menu do celular). */
export default function SeletorLojaPainel() {
  const caminho = (usePathname() || "").replace(/\/$/, "") || "/";
  const { loja, escolher } = usarLojaPainel();

  if (caminho.startsWith("/interno/entrar")) return null;

  return (
    <div className="seletor-loja-painel" role="group" aria-label="Trocar loja do painel">
      <div className="seletor-loja-painel-opcoes">
        {LOJAS_PAINEL.map((id) => {
          const rotulo = rotuloLojaPainel(id);
          return (
            <button
              key={id}
              type="button"
              className={id === loja ? "is-ativa" : undefined}
              aria-pressed={id === loja}
              data-loja-painel={id}
              onClick={() => escolher(id)}
            >
              <span className="seletor-loja-painel-nome">{rotulo}</span>
              <span className="seletor-loja-painel-inicial" aria-hidden="true">
                {rotulo.charAt(0)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
