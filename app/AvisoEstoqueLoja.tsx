import LogoWhatsApp from "./LogoWhatsApp";
import { buildWhatsAppUrl, type Unit } from "./site-config";
import "./aviso-estoque-loja.css";

export const AVISO_ESTOQUE_LOJA =
  "Estamos trabalhando para trazer o estoque desta loja para o site. Enquanto isso, peça pelo WhatsApp da loja que a gente confere pra você.";

/** Fátima e Itacolomi ainda não têm estoque no site: o aviso aponta o WhatsApp da própria loja. */
export default function AvisoEstoqueLoja({ unit }: { unit: Unit }) {
  const href = buildWhatsAppUrl(unit, `Oi, União Farma ${unit.legalLabel}! Quero consultar um produto.`, {
    campaign: "aviso_estoque",
    content: `${unit.id}_estoque`,
  });

  return (
    <aside className="aviso-estoque-loja" aria-label="Estoque desta loja">
      <p>{AVISO_ESTOQUE_LOJA}</p>
      <a
        className="button button-whatsapp"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        data-track-event="whatsapp_click"
        data-track-unit={unit.id}
        data-track-source="aviso_estoque_loja"
      >
        <LogoWhatsApp size={22} />
        Falar no WhatsApp da loja
      </a>
    </aside>
  );
}
