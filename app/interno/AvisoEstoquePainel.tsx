"use client";

import { AVISO_ESTOQUE_PAINEL } from "./loja-painel";
import { usarLojaPainel } from "./usarLojaPainel";

/** Estado claro quando a loja escolhida ainda não envia estoque para o site. Sem números inventados. */
export default function AvisoEstoquePainel() {
  const { unit } = usarLojaPainel();
  return (
    <aside className="aviso-estoque-painel" aria-label="Estoque desta loja">
      <p>
        <strong>{AVISO_ESTOQUE_PAINEL}.</strong> A loja {unit.legalLabel} ainda não envia o
        catálogo para o site, então o painel não mostra quantidade, pedido ou alerta de estoque
        desta loja.
      </p>
    </aside>
  );
}
