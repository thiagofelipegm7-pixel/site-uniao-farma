"use client";

import { usePathname } from "next/navigation";
import { LOJAS_PAINEL, rotuloCurtoLojaPainel, rotuloLojaPainel } from "./loja-painel";
import { usarLojaPainel } from "./usarLojaPainel";
import "./seletor-loja-painel.css";

/** Troca a loja do painel. Fica no bloco do logo, em uma linha só, no estilo pill. */
export default function SeletorLojaPainel() {
  const caminho = (usePathname() || "").replace(/\/$/, "") || "/";
  const { loja, escolher } = usarLojaPainel();

  if (caminho.startsWith("/interno/entrar")) return null;

  return (
    <div className="seletor-loja-painel" role="group" aria-label="Trocar loja do painel">
      <div className="seletor-loja-painel-opcoes">
        {LOJAS_PAINEL.map((id) => {
          const completo = rotuloLojaPainel(id);
          const curto = rotuloCurtoLojaPainel(id);
          return (
            <button
              key={id}
              type="button"
              className={id === loja ? "is-ativa" : undefined}
              aria-label={completo}
              title={completo}
              aria-pressed={id === loja}
              data-loja-painel={id}
              onClick={() => escolher(id)}
            >
              <span className="seletor-loja-painel-nome">{curto}</span>
              <span className="seletor-loja-painel-inicial" aria-hidden="true">
                {curto.charAt(0)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
