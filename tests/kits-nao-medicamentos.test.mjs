import assert from "node:assert/strict";
import test from "node:test";
import {
  ehPermitidoEmKit,
  filtrarLeveMaisNaoMedicamentos,
  montarKitsNaoMedicamentos,
} from "../app/kits-nao-medicamentos.ts";

test("ehPermitidoEmKit bloqueia medicamentos, MIP e itens NBCAL", () => {
  assert.equal(
    ehPermitidoEmKit({ nome: "Dipirona 500mg c/ 10cp", categoria: "Medicamentos", isMIP: true, esgotado: false }),
    false,
  );
  assert.equal(
    ehPermitidoEmKit({ nome: "Fórmula Infantil Nan Supreme 1 800g", categoria: "Infantil", isMIP: false, esgotado: false }),
    false,
  );
  assert.equal(
    ehPermitidoEmKit({ nome: "Chupeta Ortodôntica Silicone", categoria: "Infantil", isMIP: false, esgotado: false }),
    false,
  );
  assert.equal(
    ehPermitidoEmKit({ nome: "Mamadeira Anticolica 240ml", categoria: "Infantil", isMIP: false, esgotado: false }),
    false,
  );
  assert.equal(
    ehPermitidoEmKit({ nome: "Sabonete Líquido Neutro 200ml", categoria: "Higiene", isMIP: false, esgotado: false }),
    true,
  );
});

test("montarKitsNaoMedicamentos e filtrarLeveMaisNaoMedicamentos mantêm soma real e excluem remédios", () => {
  const catalogoReal = [
    { nome: "SABONETE LIQUIDO DOVE 250ML", categoria: "Higiene", lab: "Unilever", preco: 18.9, isMIP: false, esgotado: false },
    { nome: "SHAMPOO DOVE HIDRATACAO 200ML", categoria: "Higiene", lab: "Unilever", preco: 22.5, isMIP: false, esgotado: false },
    { nome: "CREME DENTAL COLGATE TOTAL 90G", categoria: "Higiene", lab: "Colgate", preco: 11.5, isMIP: false, esgotado: false },
    { nome: "DIPIRONA 500MG C/10CP", categoria: "Medicamentos", lab: "EMS", preco: 6.0, isMIP: true, esgotado: false },
  ];

  const kits = montarKitsNaoMedicamentos(catalogoReal);
  // Mesmo se alguma foto não existir no catálogo de teste, nenhum medicamento entra e se montar kit a soma é exata
  for (const kit of kits) {
    assert.ok(kit.itens.every((it) => it.categoria !== "Medicamentos"));
    assert.equal(
      kit.totalCentavos,
      kit.itens.reduce((s, it) => s + it.precoCentavos, 0),
    );
  }

  const promocoes = [
    {
      slug: "sabonete-liquido-dove-250ml",
      nome: "SABONETE LIQUIDO DOVE 250ML",
      faixas: [{ quantidade: 3, precoUnitarioCentavos: 1590 }],
    },
    {
      slug: "dipirona-500mg-c-10cp",
      nome: "DIPIRONA 500MG C/10CP",
      faixas: [{ quantidade: 2, precoUnitarioCentavos: 500 }],
    },
  ];

  const publicas = filtrarLeveMaisNaoMedicamentos(promocoes, catalogoReal);
  assert.deepEqual(
    publicas.map((p) => p.slug),
    ["sabonete-liquido-dove-250ml"],
  );
});
