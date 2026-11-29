"use client";

import { BAIRROS_RASCUNHO, ROTULO_LOJA_LONGO, lojaDoBairro, type LojaRascunho } from "./estoque-exemplo";

const LOJAS: LojaRascunho[] = ["fatima", "nacoes", "itacolomi"];

export default function SeletorLoja({
  loja,
  onEscolher,
}: {
  loja: LojaRascunho;
  onEscolher: (loja: LojaRascunho) => void;
}) {
  const bairroAtual = BAIRROS_RASCUNHO.find((item) => item.loja === loja)?.bairro ?? "";

  return (
    <div className="rascunho-seletor" role="group" aria-label="Escolher loja ou bairro">
      <p className="rascunho-seletor-titulo">Sua loja</p>
      <div className="rascunho-seletor-lojas">
        {LOJAS.map((id) => (
          <button
            key={id}
            type="button"
            className={id === loja ? "is-ativa" : undefined}
            aria-pressed={id === loja}
            onClick={() => onEscolher(id)}
          >
            {ROTULO_LOJA_LONGO[id]}
          </button>
        ))}
      </div>
      <label className="rascunho-seletor-bairro">
        Ou escolha o bairro
        <select
          value={bairroAtual}
          onChange={(evento) => {
            const proxima = lojaDoBairro(evento.target.value);
            if (proxima) onEscolher(proxima);
          }}
        >
          {BAIRROS_RASCUNHO.map((item) => (
            <option key={item.bairro} value={item.bairro}>
              {item.bairro} — {ROTULO_LOJA_LONGO[item.loja]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
