import assert from "node:assert/strict";
import test from "node:test";

import { responsiveSrcSet } from "../app/responsive-images.ts";

test("fotos do catálogo em /produtos/ não ganham srcset de variantes que não existem", () => {
  assert.equal(responsiveSrcSet("/produtos/7891035010972.webp", [480, 768]), undefined);
  assert.equal(responsiveSrcSet("/produtos/7891035010866.webp", [480, 768]), undefined);
});

test("fotos com variantes continuam com srcset", () => {
  assert.equal(
    responsiveSrcSet("/novidades/gripe-e-cuidados.webp", [480, 768]),
    "/novidades/gripe-e-cuidados-480.webp 480w, /novidades/gripe-e-cuidados-768.webp 768w",
  );
  assert.equal(
    responsiveSrcSet("/uniao-farma-nacoes-loja.webp", [480, 768, 1024]),
    "/uniao-farma-nacoes-loja-480.webp 480w, /uniao-farma-nacoes-loja-768.webp 768w, /uniao-farma-nacoes-loja-1024.webp 1024w",
  );
});

test("fotos de promoção já listadas sem variante seguem só com o src", () => {
  assert.equal(responsiveSrcSet("/promotions/cerave-creme-hidratante-85g.webp", [480, 768]), undefined);
  assert.equal(responsiveSrcSet("/promotions/sunless-kit-fps50.webp", [480, 768]), undefined);
});
