import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { limparManifestoJsAusente } from "../scripts/limpar-manifesto-js-ausente.mjs";

test("o limpador tira do manifesto o JS de CSS que o build não emitiu, e deixa o que existe", async () => {
  const raiz = await mkdtemp(path.join(tmpdir(), "manifesto-js-"));
  const clientDir = path.join(raiz, "client");
  const chunks = path.join(clientDir, "_next/static/chunks");
  await mkdir(chunks, { recursive: true });
  await writeFile(path.join(chunks, "usarLojaPainel-abc.js"), "export {}", "utf8");
  const manifestPath = path.join(raiz, "manifest.js");
  const original = `export default {
    "nav": {
      "js": [
        "/_next/static/chunks/usarLojaPainel-abc.js",
        "/_next/static/chunks/painel-inicio-MMwt-BlL.js",
        "/_next/static/chunks/metrics-polish-CAhX9fmD.js"
      ],
      "css": ["/ _next/static/css/painel-inicio.nHw9Ahhx.css"]
    }
  };
`;
  await writeFile(manifestPath, original, "utf8");
  const { removidos, texto } = await limparManifestoJsAusente({ clientDir, manifestPath });
  assert.deepEqual(removidos.sort(), [
    "/_next/static/chunks/metrics-polish-CAhX9fmD.js",
    "/_next/static/chunks/painel-inicio-MMwt-BlL.js",
  ]);
  const gravado = await readFile(manifestPath, "utf8");
  assert.equal(gravado, texto);
  assert.match(texto, /usarLojaPainel-abc\.js/);
  assert.doesNotMatch(texto, /painel-inicio-MMwt-BlL/);
  assert.doesNotMatch(texto, /metrics-polish-CAhX9fmD/);
  // arrays continuam válidos
  assert.doesNotMatch(texto, /,\s*]/);
});
