"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Unit } from "../site-config";
import {
  PAINEL_LOJA_STORAGE_KEY,
  lojaPainelTemEstoque,
  lojaPainelValida,
  unitDaLojaPainel,
} from "./loja-painel";

type ContextoLojaPainel = {
  loja: Unit["id"];
  unit: Unit;
  temEstoque: boolean;
  escolher: (loja: Unit["id"]) => void;
};

const Contexto = createContext<ContextoLojaPainel | null>(null);

/** Guarda a loja escolhida no painel e lembra a escolha nas próximas visitas. */
export function LojaPainelProvider({ children }: { children: ReactNode }) {
  const [loja, setLoja] = useState<Unit["id"]>("nacoes");

  useEffect(() => {
    try {
      const salva = lojaPainelValida(window.localStorage.getItem(PAINEL_LOJA_STORAGE_KEY));
      if (salva) setLoja(salva);
    } catch {
      // sem armazenamento: fica a Nações, que é a loja com estoque no site
    }
  }, []);

  const valor = useMemo<ContextoLojaPainel>(() => {
    const unit = unitDaLojaPainel(loja);
    return {
      loja,
      unit,
      temEstoque: lojaPainelTemEstoque(loja),
      escolher(proxima) {
        setLoja(proxima);
        try {
          window.localStorage.setItem(PAINEL_LOJA_STORAGE_KEY, proxima);
        } catch {
          // só nesta visita
        }
      },
    };
  }, [loja]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function usarLojaPainel(): ContextoLojaPainel {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error("usarLojaPainel precisa estar dentro de LojaPainelProvider");
  return ctx;
}
