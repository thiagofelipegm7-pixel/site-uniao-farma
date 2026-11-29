"use client";

import { useEffect, useState } from "react";
import { RASCUNHO_LOJA_STORAGE_KEY, lojaValida, type LojaRascunho } from "./estoque-exemplo";

export function usarLojaRascunho(): [LojaRascunho, (loja: LojaRascunho) => void] {
  const [loja, setLoja] = useState<LojaRascunho>("nacoes");

  useEffect(() => {
    try {
      const salva = lojaValida(window.localStorage.getItem(RASCUNHO_LOJA_STORAGE_KEY));
      if (salva) setLoja(salva);
    } catch {
      /* ignore */
    }
  }, []);

  function escolher(proxima: LojaRascunho) {
    setLoja(proxima);
    try {
      window.localStorage.setItem(RASCUNHO_LOJA_STORAGE_KEY, proxima);
    } catch {
      /* ignore */
    }
  }

  return [loja, escolher];
}
