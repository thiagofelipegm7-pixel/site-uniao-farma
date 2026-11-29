"use client";

import { ContentSiteHeader } from "../ContentSiteChrome";
import LogoWhatsApp from "../LogoWhatsApp";
import PublicOffersGrid from "../PublicOffersGrid";
import type { Unit } from "../site-config";
import BombomMedicao from "./BombomMedicao";
import { BOMBOM_GRUPO_URL, BOMBOM_OFERTAS_LIMITE } from "./loja-campanha";
import "../offers-polish.css";
import "./bombom.css";

function BotaoGrupo({ unitId }: { unitId: Unit["id"] | null }) {
  return (
    <a
      className="button button-whatsapp bombom-cta"
      href={BOMBOM_GRUPO_URL}
      target="_blank"
      rel="noopener noreferrer"
      data-track-event="offers_group_click"
      data-track-source="pagina_bombom"
      data-track-placement="cta_principal"
      {...(unitId ? { "data-track-unit": unitId } : {})}
    >
      <LogoWhatsApp size={24} />
      Entrar no grupo de ofertas do WhatsApp
    </a>
  );
}

export default function BombomPageClient({ unit }: { unit: Unit | null }) {
  return (
    <>
      <BombomMedicao unitId={unit?.id ?? null} />
      <ContentSiteHeader />

      <div className="offers-page bombom-page">
        <section className="hero hero-home offers-hero" aria-labelledby="bombom-titulo">
          <div className="hero-inner">
            <div className="hero-copy">
              <p className="eyebrow">Um presente da União Farma</p>
              <h1 id="bombom-titulo">Um docinho pra adoçar seu dia 🍬 Obrigado por comprar com a União Farma!</h1>
              {unit ? <p className="bombom-loja">Você comprou na loja {unit.legalLabel}.</p> : null}
              <p className="hero-lead">
                Entre no grupo de ofertas no WhatsApp para receber as promoções da semana. Se preferir, confira as
                ofertas aqui no site e peça quando quiser.
              </p>

              <div id="entrar-whatsapp">
                <BotaoGrupo unitId={unit?.id ?? null} />
              </div>
            </div>
          </div>
        </section>

        <section className="section offers-list-section" aria-labelledby="bombom-ofertas-titulo">
          <div className="section-inner">
            <p className="section-kicker">Ofertas da semana</p>
            <h2 id="bombom-ofertas-titulo">Confira algumas ofertas</h2>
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
      </div>
    </>
  );
}
