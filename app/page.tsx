import type { Metadata } from "next";
import HomePage from "./HomePage";
import { dadosDaHome } from "./shop/destaques-servidor";
import { SITE_URL } from "./site-config";

const HOME_TITLE = "Farmácia em Sabará: 3 lojas e entrega | União Farma";
const HOME_DESCRIPTION =
  "Encontre a União Farma em Nações Unidas, Fátima ou Itacolomi, em Sabará. Consulte produtos, peça pelo WhatsApp e confirme a entrega na sua região.";

export const metadata: Metadata = {
  title: { absolute: HOME_TITLE },
  description: HOME_DESCRIPTION,
  alternates: { canonical: "/" },
  openGraph: {
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    url: `${SITE_URL}/`,
    type: "website",
    images: ["/og-instagram-optimized.jpg"],
  },
  twitter: {
    card: "summary_large_image",
    title: HOME_TITLE,
    description: HOME_DESCRIPTION,
    images: ["/og-instagram-optimized.jpg"],
  },
};

// Produtos, ofertas, banners e chips são escolhidos aqui, no servidor, para irem no HTML (robôs de IA e buscadores sem JavaScript veem tudo)
// e para a página não mudar de altura quando eles chegam. Falha em uma parte: o componente busca no navegador, como antes.
export default async function Page() {
  const dados = await dadosDaHome();
  return <HomePage dados={dados} />;
}
