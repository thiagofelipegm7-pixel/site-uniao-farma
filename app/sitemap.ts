import type { MetadataRoute } from "next";
import { getPublishedNews } from "./news-content";
import { SITE_URL, UNITS } from "./site-config";
import { PAGE_LAST_UPDATED, sitemapDate } from "./sitemap-dates";
import { departamentosPublicos } from "./nacoes-unidas/produtos/departamentos";
import { getUnitPublicPath } from "./structured-data";
import { carregarCatalogoCompleto, slugify } from "./nacoes-unidas/produtos/catalogo";
import { itensElegiveisGoogle } from "./nacoes-unidas/produtos/google-shopping";
import datasProdutos from "./nacoes-unidas/produtos/dados/datas-produtos.json";

/** Data real da última alteração de cada produto (S-08), gerada por scripts/gerar-assets-catalogo.mjs. */
const DATAS_PRODUTOS = datasProdutos as unknown as Record<string, [string, string]>;

/** Data do catálogo publicado (export do sistema da loja); sem data, a do departamento. */
function dataDoCatalogo(): Date {
  const gerado = carregarCatalogoCompleto().geradoEm;
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(gerado ?? "");
  return sitemapDate(m ? m[1] : PAGE_LAST_UPDATED.departamentos);
}

export default function sitemap(): MetadataRoute.Sitemap {
  const news = getPublishedNews();
  const catalogoData = dataDoCatalogo();
  const latestNews = news.reduce<string>((latest, article) => {
    return article.publishedAt > latest ? article.publishedAt : latest;
  }, PAGE_LAST_UPDATED.novidades);

  const unitDates: Record<(typeof UNITS)[number]["id"], string> = {
    fatima: PAGE_LAST_UPDATED.fatima,
    nacoes: PAGE_LAST_UPDATED.nacoes,
    itacolomi: PAGE_LAST_UPDATED.itacolomi,
  };

  return [
    {
      url: `${SITE_URL}/`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.home),
      changeFrequency: "weekly",
      priority: 1,
    },
    ...UNITS.map((unit) => ({
      url: `${SITE_URL}${getUnitPublicPath(unit)}`,
      lastModified: sitemapDate(unitDates[unit.id]),
      changeFrequency: "weekly" as const,
      priority: 0.95,
    })),
    ...departamentosPublicos().map((d) => ({
      url: `${SITE_URL}/departamentos/${d.slug}`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.departamentos),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    {
      url: `${SITE_URL}/ofertas`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.ofertas),
      changeFrequency: "weekly",
      priority: 0.9,
    },
    {
      url: `${SITE_URL}/receita`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.receita),
      changeFrequency: "monthly",
      priority: 0.85,
    },
    {
      url: `${SITE_URL}/novidades`,
      lastModified: sitemapDate(latestNews),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/perguntas`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.perguntas),
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${SITE_URL}/institucional`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.institucional),
      changeFrequency: "yearly",
      priority: 0.4,
    },
    {
      url: `${SITE_URL}/farmacia-em-sabara`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.farmaciaEmSabara),
      changeFrequency: "monthly",
      priority: 0.8,
    },
    {
      url: `${SITE_URL}/farmacia-aberta-domingo-sabara`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.abertaDomingo),
      changeFrequency: "monthly",
      priority: 0.85,
    },
    {
      url: `${SITE_URL}/entrega-de-medicamentos-em-sabara`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.entrega),
      changeFrequency: "monthly",
      priority: 0.75,
    },
    {
      url: `${SITE_URL}/jardim-vitoria`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.jardimVitoria),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${SITE_URL}/perfumaria-em-sabara`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.perfumaria),
      changeFrequency: "monthly",
      priority: 0.7,
    },
    ...news.map((article) => ({
      url: `${SITE_URL}/novidades/${article.slug}`,
      lastModified: new Date(`${article.publishedAt}T12:00:00-03:00`),
      changeFrequency: "monthly" as const,
      priority: 0.65,
    })),
    {
      url: `${SITE_URL}/privacidade`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.privacidade),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/termos`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.termos),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    {
      url: `${SITE_URL}/trocas-e-devolucoes`,
      lastModified: sitemapDate(PAGE_LAST_UPDATED.trocas),
      changeFrequency: "yearly",
      priority: 0.3,
    },
    // Páginas de produto: só as de elegivelGoogle (não medicamento, em estoque, com foto). Medicamento fica fora (noindex).
    ...itensElegiveisGoogle().map((item) => ({
      url: `${SITE_URL}/nacoes-unidas/produtos/${slugify(item.nome)}`,
      lastModified: DATAS_PRODUTOS[slugify(item.nome)] ? sitemapDate(DATAS_PRODUTOS[slugify(item.nome)][1]) : catalogoData,
      changeFrequency: "weekly" as const,
      priority: 0.5,
    })),
  ];
}
