"use client";

import { trackEvent } from "./analytics";
import WebImage from "./WebImage";
import { responsiveSrcSet } from "./responsive-images";
import "./encarte.css";
import {
  formatOfferDate,
  formatOfferPrice,
  getPublicOffers,
  isMedicationOffer,
  MEDICATION_WARNING,
  OFFER_CATEGORY_LABELS,
  type Offer,
} from "./offers";
import Preco from "./nacoes-unidas/produtos/Preco";
import { EtiquetaOferta } from "./visual-fase2";

type OfferConsultCardProps = {
  offer: Offer;
  chooseHref?: string;
  chooseLabel?: string;
};

function OfferConsultCard({ offer, chooseHref = "#ofertas-whatsapp", chooseLabel = "Escolher loja" }: OfferConsultCardProps) {
  const price = offer.currentPrice !== null ? formatOfferPrice(offer.currentPrice) : "preço sob consulta";
  const alt = `${offer.name} em oferta na União Farma. ${price}, enquanto durar o estoque.`;

  return (
    <article className="offer-consult-card">
      <div className="offer-consult-image">
        {offer.image ? (
          <WebImage
            src={offer.image}
            alt={alt}
            width={480}
            height={480}
            sizes="(max-width: 720px) 80vw, 280px"
            srcSet={responsiveSrcSet(offer.image, [480, 768])}
          />
        ) : (
          <span>{offer.placeholderLabel ?? "Oferta"}</span>
        )}
      </div>
      <div className="offer-consult-body">
        {offer.regulatoryClass !== "prescription_listed" ? (
          <div className="selos-linha">
            <EtiquetaOferta />
          </div>
        ) : null}
        <p className="offer-consult-brand">
          {offer.brand || OFFER_CATEGORY_LABELS[offer.category]}
        </p>
        <h3>{offer.name}</h3>
        {offer.currentPrice !== null ? (
          <p className="offer-consult-price">
            <Preco precoFmt={formatOfferPrice(offer.currentPrice)} />
            {!offer.condicao && offer.previousPrice && offer.previousPriceConfirmed ? (
              <s>
                <span className="sr-only">De </span>
                {formatOfferPrice(offer.previousPrice)}
              </s>
            ) : null}
          </p>
        ) : (
          <p className="offer-consult-price offer-consult-price-ask">Preço sob consulta</p>
        )}
        {offer.condicao ? <p className="offer-consult-cond">{offer.condicao}</p> : null}
        <p className="offer-consult-cond">
          {offer.validityType === "date" && offer.validUntil
            ? `Válida até ${formatOfferDate(offer.validUntil)}. Enquanto durar o estoque.`
            : "Enquanto durar o estoque"}
        </p>
        {offer.regulatoryClass === "prescription_listed" ? <p className="offer-legal">Venda sob prescrição médica.</p> : null}
        {isMedicationOffer(offer) ? <p className="offer-legal">{MEDICATION_WARNING}</p> : null}
        <a
          className="offer-consult-choose"
          href={chooseHref}
          aria-label={`${chooseLabel} para consultar ${offer.name} por ${price}`}
          onClick={() => {
            try {
              sessionStorage.setItem("uf_selected_offer", offer.id);
            } catch {
              /* ignore */
            }
            trackEvent("offer_choose_store", {
              offer_id: offer.id,
              source: "encarte_grid",
            });
          }}
        >
          {chooseLabel}
        </a>
      </div>
    </article>
  );
}

export default function PublicOffersGrid({
  limit,
  chooseHref = "#ofertas-whatsapp",
  chooseLabel = "Escolher loja",
}: {
  limit?: number;
  chooseHref?: string;
  chooseLabel?: string;
} = {}) {
  const offers = getPublicOffers();
  const visible = typeof limit === "number" ? offers.slice(0, limit) : offers;

  if (visible.length === 0) {
    return (
      <p className="offers-empty-note">As ofertas da semana entram no ar depois da confirmação com as lojas.</p>
    );
  }

  return (
    <div className="offer-consult-grid" aria-label="Ofertas em destaque">
      {visible.map((offer) => (
        <OfferConsultCard
          key={offer.id}
          offer={offer}
          chooseHref={chooseHref}
          chooseLabel={chooseLabel}
        />
      ))}
    </div>
  );
}
