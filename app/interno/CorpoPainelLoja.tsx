"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import AvisoEstoquePainel from "./AvisoEstoquePainel";
import SeletorLojaPainel from "./SeletorLojaPainel";
import { rotaPainelPrecisaEstoque } from "./loja-painel";
import { usarLojaPainel } from "./usarLojaPainel";

/** Corpo das telas internas: o seletor no topo e, se a loja não tiver estoque, o aviso no lugar dos dados. */
export default function CorpoPainelLoja({ children }: { children: ReactNode }) {
  const caminho = (usePathname() || "").replace(/\/$/, "") || "/";
  const { temEstoque } = usarLojaPainel();
  const entrar = caminho.startsWith("/interno/entrar");
  const mostrarAviso = !entrar && !temEstoque && rotaPainelPrecisaEstoque(caminho);

  return (
    <div className="interno-corpo">
      {entrar ? null : <SeletorLojaPainel />}
      {mostrarAviso ? <AvisoEstoquePainel /> : children}
    </div>
  );
}
