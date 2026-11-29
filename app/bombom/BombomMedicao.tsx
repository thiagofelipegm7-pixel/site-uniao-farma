"use client";

import { useEffect } from "react";
import { trackEvent, type GaStore } from "../analytics";
import type { Unit } from "../site-config";

const STORE_BY_UNIT: Record<Unit["id"], GaStore> = {
  fatima: "fatima",
  nacoes: "nacoes_unidas",
  itacolomi: "itacolomi",
};

/**
 * Visita à página do cartão: loja + UTM, com os nomes reservados do GA4 prefixados em `link_*`.
 * Só registra depois do aceite do banner (trackEvent já respeita o consentimento).
 */
export default function BombomMedicao({ unitId }: { unitId: Unit["id"] | null }) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    trackEvent("bombom_view", {
      unit: unitId ?? undefined,
      store: unitId ? STORE_BY_UNIT[unitId] : "geral",
      source: params.get("utm_source") || "cartao_entrega",
      medium: params.get("utm_medium") || "impresso",
      campaign: params.get("utm_campaign") || "bombom",
      link_location: "pagina_bombom",
    });
  }, [unitId]);

  return null;
}
