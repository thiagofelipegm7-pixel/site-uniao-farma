import {
  formatOfferDate,
  formatOfferPrice,
  getPublicOffers,
  precoAnteriorConfirmado,
} from "../../offers";
import { SITE_URL } from "../../site-config";

export const dynamic = "force-dynamic";

/** Public offers for the local n8n publisher. Includes only offers the site already allows to publish. */
export function GET() {
  const offers = getPublicOffers()
    .filter((offer) => Boolean(offer.image) && offer.availability !== "unavailable")
    .map((offer) => {
      const previousPrice = precoAnteriorConfirmado(offer);
      const lines = [
        `*${offer.name}*`,
        `Por *${formatOfferPrice(offer.currentPrice!)}*`,
        previousPrice ? `De ${formatOfferPrice(previousPrice)}` : null,
        offer.condicao,
        offer.validUntil ? `Válida até ${formatOfferDate(offer.validUntil)}.` : null,
        offer.validityType === "while_stock_lasts" ? "Enquanto durarem os estoques." : null,
        `Confira as ofertas e condições: ${new URL("/ofertas", SITE_URL).toString()}`,
      ].filter((line): line is string => Boolean(line));

      return {
        id: offer.id,
        updatedAt: offer.updatedAt,
        caption: lines.join("\n"),
        imageUrl: new URL(offer.image!, SITE_URL).toString(),
      };
    });

  return Response.json(
    { offers },
    { headers: { "Cache-Control": "no-store" } },
  );
}
