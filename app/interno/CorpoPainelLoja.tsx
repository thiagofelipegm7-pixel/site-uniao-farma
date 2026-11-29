"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import AvisoEstoquePainel from "./AvisoEstoquePainel";
import { rotaPainelPrecisaEstoque } from "./loja-painel";
import { usarLojaPainel } from "./usarLojaPainel";

/** Corpo das telas internas: se a loja não tiver estoque, o aviso entra no lugar dos dados. */
export default function CorpoPainelLoja({ children }: { children: ReactNode }) {
  const caminho = (usePathname() || "").replace(/\/$/, "") || "/";
  const { temEstoque, pronta } = usarLojaPainel();
  const entrar = caminho.startsWith("/interno/entrar");
  const precisaEstoque = !entrar && rotaPainelPrecisaEstoque(caminho);

  if (precisaEstoque && !pronta) {
    return <div className="interno-corpo" aria-busy="true" data-loja-painel-pendente="true" />;
  }

  const mostrarAviso = precisaEstoque && !temEstoque;
  return <div className="interno-corpo">{mostrarAviso ? <AvisoEstoquePainel /> : children}</div>;
}
