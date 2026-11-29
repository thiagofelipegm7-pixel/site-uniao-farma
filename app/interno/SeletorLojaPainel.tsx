"use client";

import { useEffect, useId, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { LOJAS_PAINEL, rotuloCurtoLojaPainel, rotuloLojaPainel } from "./loja-painel";
import { usarLojaPainel } from "./usarLojaPainel";
import "./seletor-loja-painel.css";

/** Troca a loja do painel. O chip fica no bloco do logo, na linha do subtítulo, no lugar da antiga etiqueta. */
export default function SeletorLojaPainel() {
  const caminho = (usePathname() || "").replace(/\/$/, "") || "/";
  const { loja, escolher } = usarLojaPainel();
  const [aberto, setAberto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const completo = rotuloLojaPainel(loja);
  const curto = rotuloCurtoLojaPainel(loja);

  useEffect(() => {
    if (!aberto) return;
    function fecharFora(evento: MouseEvent) {
      if (raiz.current && !raiz.current.contains(evento.target as Node)) setAberto(false);
    }
    function fecharTecla(evento: KeyboardEvent) {
      if (evento.key === "Escape") setAberto(false);
    }
    document.addEventListener("mousedown", fecharFora);
    document.addEventListener("keydown", fecharTecla);
    return () => {
      document.removeEventListener("mousedown", fecharFora);
      document.removeEventListener("keydown", fecharTecla);
    };
  }, [aberto]);

  if (caminho.startsWith("/interno/entrar")) return null;

  return (
    <div
      ref={raiz}
      className={`seletor-loja-painel${aberto ? " seletor-loja-painel--aberto" : ""}`}
    >
      <button
        type="button"
        className="seletor-loja-painel-chip"
        aria-label={`Trocar loja: ${completo}`}
        title={completo}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-controls={menuId}
        onClick={() => setAberto((v) => !v)}
      >
        <span className="seletor-loja-painel-nome">{curto}</span>
        <span className="seletor-loja-painel-inicial" aria-hidden="true">
          {curto.charAt(0)}
        </span>
        <svg className="seletor-loja-painel-seta" viewBox="0 0 12 12" width="10" height="10" aria-hidden="true">
          <path d="M2.5 4.5 L6 8 L9.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {aberto ? (
        <div className="seletor-loja-painel-menu" role="menu" id={menuId} aria-label="Lojas do painel">
          {LOJAS_PAINEL.map((id) => {
            const nome = rotuloLojaPainel(id);
            const ativa = id === loja;
            return (
              <button
                key={id}
                type="button"
                role="menuitemradio"
                aria-checked={ativa}
                className={ativa ? "is-ativa" : undefined}
                title={nome}
                aria-label={nome}
                data-loja-painel={id}
                onClick={() => {
                  escolher(id);
                  setAberto(false);
                }}
              >
                <span>{nome}</span>
                {ativa ? (
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                    <path d="M3.2 8.3 L6.4 11.4 L12.8 4.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
