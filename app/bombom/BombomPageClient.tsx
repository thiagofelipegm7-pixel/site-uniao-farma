"use client";

import { useEffect, useState } from "react";
import LogoWhatsApp from "../LogoWhatsApp";
import PublicOffersGrid from "../PublicOffersGrid";
import type { Unit } from "../site-config";
import BombomMedicao from "./BombomMedicao";
import { BOMBOM_GRUPO_URL, BOMBOM_OFERTAS_LIMITE } from "./loja-campanha";
import "../offers-polish.css";
import "./bombom.css";

type PosicaoCta = "topo" | "fixo";

function BotaoGrupo({ unitId, posicao }: { unitId: Unit["id"] | null; posicao: PosicaoCta }) {
  return (
    <a
      className={`button button-whatsapp bombom-cta bombom-cta-${posicao}`}
      href={BOMBOM_GRUPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      data-track-event="offers_group_click"
      data-track-source="pagina_bombom"
      data-track-placement={posicao === "topo" ? "cta_topo" : "cta_fixo"}
      data-track-position={posicao}
      {...(unitId ? { "data-track-unit": unitId } : {})}
    >
      <LogoWhatsApp size={posicao === "topo" ? 28 : 24} />
      Entrar no grupo de ofertas do WhatsApp
    </a>
  );
}

/** Só aparece no celular, depois que o botão do topo sai da tela. */
function BombomCtaFixo({ unitId }: { unitId: Unit["id"] | null }) {
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    const alvo = document.getElementById("entrar-whatsapp");
    if (!alvo || typeof IntersectionObserver === "undefined") return;
    const olho = new IntersectionObserver(([entrada]) => setVisivel(!entrada.isIntersecting), { threshold: 0 });
    olho.observe(alvo);
    return () => olho.disconnect();
  }, []);

  return (
    <div className={`bombom-cta-fixo${visivel ? " is-visivel" : ""}`} aria-hidden={!visivel}>
      <BotaoGrupo unitId={unitId} posicao="fixo" />
    </div>
  );
}

export default function BombomPageClient({ unit }: { unit: Unit | null }) {
  return (
    <>
      <BombomMedicao unitId={unit?.id ?? null} />

      <div className="offers-page bombom-page">
        <header className="bombom-marca">
          <p>
            União Farma
            <span>Sabará</span>
          </p>
        </header>

        <section className="hero hero-home offers-hero bombom-hero" aria-labelledby="bombom-titulo">
          <div className="hero-inner">
            <div className="hero-copy">
              <h1 id="bombom-titulo">Obrigado pela compra! 🍬</h1>
              {unit ? <p className="bombom-loja">Você comprou na loja {unit.legalLabel}.</p> : null}
              <p className="hero-lead bombom-valor">
                Entre no grupo e receba ofertas que só saem por lá, direto no seu WhatsApp
              </p>

              <div id="entrar-whatsapp">
                <BotaoGrupo unitId={unit?.id ?? null} posicao="topo" />
              </div>

              <ul className="bombom-confianca">
                <li>Só 1 a 3 ofertas por dia, sem spam</li>
                <li>Você pode sair do grupo quando quiser</li>
                <li>Grupo oficial da União Farma Sabará (3 lojas)</li>
                <li>Peça pelo WhatsApp ou pelo site, quando quiser</li>
              </ul>
            </div>
          </div>
        </section>

        <section className="section offers-list-section" aria-labelledby="bombom-ofertas-titulo">
          <div className="section-inner">
            <h2 id="bombom-ofertas-titulo">Um gostinho do que sai no grupo</h2>
            <PublicOffersGrid
              limit={BOMBOM_OFERTAS_LIMITE}
              chooseHref="#entrar-whatsapp"
              chooseLabel="Entrar no grupo"
            />
            <p className="bombom-ofertas-mais">
              <a href="/ofertas">Ver todas as ofertas</a>
            </p>
          </div>
        </section>

        <BombomCtaFixo unitId={unit?.id ?? null} />
      </div>
    </>
  );
}
