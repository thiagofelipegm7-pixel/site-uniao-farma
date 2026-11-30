"use client";

import { useEffect, useState, type ComponentType } from "react";

type PainelFotosProps = { modo: "produtos"; descricao: string };

/** Monta o painel pesado só no navegador; o Worker entrega um shell leve para esta página interna. */
export default function PainelFotosClient() {
  const [PainelFotos, setPainelFotos] = useState<ComponentType<PainelFotosProps> | null>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let ativo = true;
    import("../../components/PainelFotos")
      .then(({ default: Componente }) => {
        if (ativo) setPainelFotos(() => Componente);
      })
      .catch(() => {
        if (ativo) setFalhou(true);
      });
    return () => {
      ativo = false;
    };
  }, []);

  if (PainelFotos) return <PainelFotos modo="produtos" descricao="" />;

  return (
    <section aria-busy={!falhou}>
      <h1>Fotos dos produtos</h1>
      <p role={falhou ? "alert" : "status"}>
        {falhou ? "Não consegui carregar o painel. Atualize a página para tentar novamente." : "Carregando painel de produtos…"}
      </p>
    </section>
  );
}
