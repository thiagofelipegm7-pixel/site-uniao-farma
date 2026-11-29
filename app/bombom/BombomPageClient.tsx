"use client";

import { ContentSiteHeader } from "../ContentSiteChrome";
import LogoWhatsApp from "../LogoWhatsApp";
import PublicOffersGrid from "../PublicOffersGrid";
import type { Unit } from "../site-config";
import BombomMedicao from "./BombomMedicao";
import { BOMBOM_OFERTAS_LIMITE, bombomWhatsAppUrl, LOJAS_DA_CAMPANHA } from "./loja-campanha";
import "../offers-polish.css";
import "./bombom.css";

function BotaoWhatsApp({ unit, principal }: { unit: Unit; principal?: boolean }) {
  return (
    <a
      className={`button button-whatsapp bombom-cta`}
      href={bombomWhatsAppUrl(unit)}
      target="_blank"
      rel="noopener noreferrer"
      data-track-event="whatsapp_click"
      data-track-unit={unit.id}
      data-track-source="pagina_bombom"
      data-track-placement={principal ? "cta_principal" : "escolha_loja"}
    >
      <LogoWhatsApp size={24} />
      {principal ? "Entrar nas ofertas do WhatsApp" : `Entrar nas ofertas — ${unit.legalLabel}`}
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
                Entre no WhatsApp da loja para receber as ofertas da semana. A conversa já abre com a mensagem “Quero
                entrar nas ofertas”. Se preferir, confira as promoções aqui no site e peça quando quiser.
              </p>

              <div id="entrar-whatsapp">
                {unit ? (
                  <BotaoWhatsApp unit={unit} principal />
                ) : (
                  <div className="bombom-cta-lista">
                    <p>Escolha a loja para entrar nas ofertas do WhatsApp:</p>
                    {LOJAS_DA_CAMPANHA.map((loja) => (
                      <BotaoWhatsApp key={loja.id} unit={loja} />
                    ))}
                  </div>
                )}
              </div>

              <aside className="bombom-beneficio" aria-label="Benefício da campanha, ainda a confirmar">
                <p>
                  <strong>Benefício da campanha (ainda a confirmar):</strong> frete grátis na próxima compra.
                </p>
                <span className="bombom-beneficio-aviso">
                  Placeholder. A loja ainda vai confirmar este benefício antes de imprimir o cartão. Não é desconto em
                  medicamento.
                </span>
              </aside>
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
              chooseLabel="Pedir no WhatsApp"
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
