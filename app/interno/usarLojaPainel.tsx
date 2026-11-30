"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Unit } from "../site-config";
import {
  PAINEL_LOJA_STORAGE_KEY,
  lojaPainelTemEstoque,
  lojaPainelValida,
  unitDaLojaPainel,
} from "./loja-painel";

/** Evento nesta mesma aba: o `storage` do navegador só avisa as outras. */
export const PAINEL_LOJA_EVENTO = "painel-loja";

type ContextoLojaPainel = {
  loja: Unit["id"];
  unit: Unit;
  temEstoque: boolean;
  /** Fica verdadeiro depois de ler o que está salvo no navegador, para não mostrar a loja errada no primeiro desenho. */
  pronta: boolean;
  escolher: (loja: Unit["id"]) => void;
};

const Contexto = createContext<ContextoLojaPainel | null>(null);

export function lerLojaSalvaDoPainel(): Unit["id"] {
  try {
    return lojaPainelValida(window.localStorage.getItem(PAINEL_LOJA_STORAGE_KEY)) ?? "nacoes";
  } catch {
    return "nacoes";
  }
}

function lojaDoServidor(): Unit["id"] {
  return "nacoes";
}

function assinarLojaPainel(aoMudar: () => void) {
  const naStorage = (evento: StorageEvent) => {
    if (evento.key === null || evento.key === PAINEL_LOJA_STORAGE_KEY) aoMudar();
  };
  const naMesmaAba = () => aoMudar();
  window.addEventListener("storage", naStorage);
  window.addEventListener(PAINEL_LOJA_EVENTO, naMesmaAba);
  return () => {
    window.removeEventListener("storage", naStorage);
    window.removeEventListener(PAINEL_LOJA_EVENTO, naMesmaAba);
  };
}

function avisarTrocaLojaPainel() {
  window.dispatchEvent(new Event(PAINEL_LOJA_EVENTO));
}

/** Guarda a loja escolhida no painel e lembra a escolha nas próximas visitas e nas outras abas. */
export function LojaPainelProvider({ children }: { children: ReactNode }) {
  const loja = useSyncExternalStore(assinarLojaPainel, lerLojaSalvaDoPainel, lojaDoServidor);
  const [pronta, setPronta] = useState(false);

  useEffect(() => {
    setPronta(true);
    try {
      const bruta = window.localStorage.getItem(PAINEL_LOJA_STORAGE_KEY);
      if (bruta && !lojaPainelValida(bruta)) {
        window.localStorage.removeItem(PAINEL_LOJA_STORAGE_KEY);
      }
    } catch {
      // sem armazenamento: a loja fica a Nações
    }
  }, []);

  const escolher = useCallback((proxima: Unit["id"]) => {
    try {
      window.localStorage.setItem(PAINEL_LOJA_STORAGE_KEY, proxima);
    } catch {
      // ainda avisamos esta aba
    }
    avisarTrocaLojaPainel();
  }, []);

  const valor = useMemo<ContextoLojaPainel>(() => {
    const unit = unitDaLojaPainel(loja);
    return {
      loja,
      unit,
      temEstoque: lojaPainelTemEstoque(loja),
      pronta,
      escolher,
    };
  }, [loja, pronta, escolher]);

  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

export function usarLojaPainel(): ContextoLojaPainel {
  const ctx = useContext(Contexto);
  if (!ctx) throw new Error("usarLojaPainel precisa estar dentro de LojaPainelProvider");
  return ctx;
}
