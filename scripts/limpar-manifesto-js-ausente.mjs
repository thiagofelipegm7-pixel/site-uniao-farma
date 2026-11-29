import { readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HREF_RE = /"(\/_next\/static\/chunks\/[^"]+\.js)"/g;

/**
 * O vinext/rolldown lista, no manifesto RSC, um .js para alguns CSS
 * importados em componentes cliente. Esse arquivo não é emitido, e o
 * HTML acaba com <link rel="modulepreload"> em 404 (ex.: painel-inicio-*.js
 * em /interno/entrar). Esta etapa tira do manifesto o que não existe em disco.
 */
export async function limparManifestoJsAusente({ clientDir, manifestPath }) {
  const original = await readFile(manifestPath, "utf8");
  const refs = [...original.matchAll(HREF_RE)].map((m) => m[1]);
  const ausentes = [];
  for (const href of new Set(refs)) {
    const disco = path.join(clientDir, href.replace(/^\//, ""));
    try {
      await stat(disco);
    } catch {
      ausentes.push(href);
    }
  }
  if (ausentes.length === 0) {
    return { removidos: [], texto: original };
  }

  let texto = original;
  for (const href of ausentes) {
    const quoted = href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    texto = texto.replace(new RegExp(`\\s*"${quoted}",?`, "g"), "");
  }
  texto = texto.replace(/,(\s*])/g, "$1");
  await writeFile(manifestPath, texto, "utf8");
  return { removidos: ausentes, texto };
}

export async function limparManifestosDoBuild(raiz = new URL("../dist", import.meta.url)) {
  const dist = typeof raiz === "string" ? raiz : fileURLToPath(raiz);
  const clientDir = path.join(dist, "client");
  const encontrados = [];

  async function andar(dir) {
    let entradas;
    try {
      entradas = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entrada of entradas) {
      const cheio = path.join(dir, entrada.name);
      if (entrada.isDirectory()) await andar(cheio);
      else if (entrada.name === "__vite_rsc_assets_manifest.js") encontrados.push(cheio);
    }
  }

  await andar(dist);
  const relatorio = [];
  for (const manifestPath of encontrados) {
    const { removidos } = await limparManifestoJsAusente({ clientDir, manifestPath });
    relatorio.push({ manifestPath, removidos });
  }
  return relatorio;
}

const esteArquivo = fileURLToPath(import.meta.url);
if (process.argv[1] && path.resolve(process.argv[1]) === esteArquivo) {
  const relatorio = await limparManifestosDoBuild();
  for (const item of relatorio) {
    if (item.removidos.length) {
      console.log(`${path.relative(process.cwd(), item.manifestPath)}: removeu ${item.removidos.join(", ")}`);
    }
  }
}
