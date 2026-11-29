import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const ler = (a) => readFile(new URL(`../${a}`, import.meta.url), "utf8");
const lib = () => import("../app/variacoes-sugestao.ts");

test("sugestão: lê o tamanho no nome do produto e monta o título do cartão", async () => {
  const { sugerirGrupo } = await lib();
  const r = sugerirGrupo(["FRALDA BABYSEC BABYSEC PREMIUM SHORTINHO G 48", "FRALDA BABYSEC BABYSEC PREMIUM SHORTINHO M 60", "FRALDA BABYSEC BABYSEC PREMIUM SHORTINHO XXG 42UND"]);
  assert.deepEqual(r.rotulos, ["G", "M", "XXG"]);
  assert.equal(r.tipo, "Tamanho");
  assert.equal(r.titulo, "Fralda Babysec Premium Shortinho", "palavras comuns, sem repetir BABYSEC e sem o número");
  // Nomes diferentes na marca/linha (Pampers): o tamanho ainda é achado.
  const p = sugerirGrupo(["FRALDA PAMPERS SUPSEQUI MEGA G 1X34UN", "FRALDA PAMPERS SUPSEQUI MEGA M 1X40UN", "FRALDA PAMPERS SUPSEQUI MEGA P 42UN", "FRALDA PAMPERS SUPERSEC MEGA XG 1X32UN"]);
  assert.deepEqual(p.rotulos, ["G", "M", "P", "XG"]);
  assert.equal(p.tipo, "Tamanho");
  const h = sugerirGrupo(["FRALDA HIPOPO XG 50UND", "FRALDA HIPOPO XXG 40UND", "FRALDA HIPOPO G 60 UN", "FRALDA HIPOPO M 70 UN", "FRALDA HIPOPO P 80 UN"]);
  assert.deepEqual(h.rotulos, ["XG", "XXG", "G", "M", "P"], "a ordem dos produtos é mantida");
});

test("sugestão: cor, medida e casos sem sugestão segura", async () => {
  const { sugerirGrupo } = await lib();
  const c = sugerirGrupo(["FITA FRALDA CREMER AZUL", "FITA FRALDA CREMER BRANCA", "FITA FRALDA CREMER ROSA"]);
  assert.deepEqual(c.rotulos, ["Azul", "Branca", "Rosa"]);
  assert.equal(c.tipo, "Cor");
  assert.equal(c.titulo, "Fita Fralda Cremer");
  // Medida: serve de nome da opção, mas não decide o tipo.
  const m = sugerirGrupo(["SHAMPOO SUAVE 200ML", "SHAMPOO SUAVE 400ML"]);
  assert.deepEqual(m.rotulos, ["200ml", "400ml"]);
  assert.equal(m.tipo, null);
  // "500 G" é gramas, não o tamanho G.
  const g = sugerirGrupo(["ARROZ TESTE 500 G", "ARROZ TESTE 1 KG"]);
  assert.deepEqual(g.rotulos, ["500 G", "1 Kg"]);
  assert.equal(g.tipo, null, "G depois de número não vira o tamanho G");
  // Só um produto: não há com o que comparar.
  assert.deepEqual(sugerirGrupo(["FRALDA TESTE G 10"]), { rotulos: [""], tipo: null, titulo: "" });
  // Só o número muda: a diferença é o número.
  assert.deepEqual(sugerirGrupo(["FRALDA TESTE G 10", "FRALDA TESTE G 20"]).rotulos, ["10", "20"]);
  // Dois produtos que dariam o mesmo nome de opção (G e G) ficam vazios para a equipe escolher; o que é único é mantido.
  assert.deepEqual(sugerirGrupo(["FRALDA G 10", "FRALDA G 20", "FRALDA M 30"]).rotulos, ["", "", "M"]);
});

test("painel: preenche os campos vazios ao adicionar e no botão, sem apagar o que a equipe digitou", async () => {
  const painel = await ler("app/components/VariacoesPainel.tsx");
  assert.match(painel, /import \{ sugerirGrupo \} from "\.\.\/variacoes-sugestao";/);
  assert.match(painel, /Sugerir nomes pelos produtos/);
  assert.match(painel, /Nomes sugeridos pelo nome dos produtos\. Confira antes de salvar\./);
  // Só preenche o que está vazio.
  assert.match(painel, /if \(l\.rotulo\.trim\(\) \|\| !s\.rotulos\[i\]\) return l;/);
});

test("painel: as variações ficam no cartão de configuração do produto (Produtos), só fora de medicamento e com código de barras", async () => {
  const [fotos, colecoes, variacoes, publicidade] = await Promise.all([
    ler("app/components/PainelFotos.tsx"),
    ler("app/components/ColecoesPainel.tsx"),
    ler("app/components/VariacoesPainel.tsx"),
    ler("app/components/PublicidadeAbas.tsx"),
  ]);
  // A aba Coleções não existe mais na Publicidade: o caminho é Produtos > engrenagem do produto.
  assert.doesNotMatch(publicidade, /id: "colecoes"/);
  assert.match(fotos, /import VariacoesPainel from "\.\/VariacoesPainel";/);
  const montagem = 'categoriaEfetiva(l) !== "Medicamentos" && !l.semCodigo && /^\\d{8,14}$/.test(l.ean) ? <VariacoesPainel ean={l.ean} nome={nomeAtual(l).texto} /> : null';
  assert.ok(fotos.includes(montagem), "montado só fora de medicamento e com código de barras válido");
  // Dentro do bloco de gestão (modo "produtos"), antes do fim dele.
  assert.ok(fotos.indexOf("<VariacoesPainel") > fotos.indexOf("{mostraGestao ? <>"), "montado depois do início do bloco de gestão");
  assert.doesNotMatch(colecoes, /VariacoesPainel/, "o painel antigo de coleções não é mais aberto: sem montagem duplicada");
  assert.match(variacoes, /import "\.\.\/interno\/colecoes\/colecoes\.css";/); // a página de Produtos não carregava esse estilo
});
