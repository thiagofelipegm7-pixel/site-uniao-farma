/**
 * Sugestão do nome de cada opção (tamanho, cor...) e do título do cartão, lida do nome dos produtos do grupo.
 * Ex.: "FRALDA BABYSEC PREMIUM SHORTINHO G 48" e "... M 60" viram "G" e "M", e o título "Fralda Babysec Premium Shortinho".
 * É só uma sugestão: o painel preenche os campos vazios e a equipe confere antes de salvar.
 * Sem dependência de servidor: roda no navegador do painel.
 */

const TAMANHOS = new Set(["RN", "PP", "P", "M", "G", "GG", "XG", "XGG", "XXG", "XXGG", "XXXG", "EG", "EGG", "EXG", "EXGG", "U", "UNICO", "UNICA"]);
const CORES = new Set([
  "AZUL", "ROSA", "BRANCO", "BRANCA", "PRETO", "PRETA", "VERDE", "VERMELHO", "VERMELHA", "AMARELO", "AMARELA", "LARANJA", "ROXO", "ROXA",
  "LILAS", "CINZA", "MARROM", "BEGE", "NUDE", "DOURADO", "DOURADA", "PRATA", "TRANSPARENTE", "INCOLOR", "VINHO", "TURQUESA", "SALMAO", "CORAL",
]);
const MEDIDA = /^\d+([.,]\d+)?(ML|G|KG|L|MG|MCG|UN|UND|UNID|CPR|CAPS|M)$/;
const PEQUENAS = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "COM", "SEM", "PARA", "EM", "NA", "NO"]);

export type TipoSugerido = "Tamanho" | "Cor";
export type SugestaoGrupo = { rotulos: string[]; tipo: TipoSugerido | null; titulo: string };

const normalizar = (texto: string) => texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
const tokensDe = (nome: string) => normalizar(nome).split(/\s+/).filter(Boolean);
const capitalizar = (t: string, i = 1) => (i > 0 && PEQUENAS.has(t) ? t.toLowerCase() : t.charAt(0) + t.slice(1).toLowerCase());
const ehNumero = (t: string | undefined) => !!t && /^\d+([.,]\d+)?$/.test(t);

type Achado = { texto: string; tipo: TipoSugerido | null };

/** O que diferencia este produto dos outros do grupo: tamanho (G, XG...), cor (Azul...), medida (200ml) ou, na falta, as palavras que só ele tem. */
function achar(tokens: string[], comuns: Set<string>): Achado {
  const indices = tokens.map((t, i) => i).filter((i) => !comuns.has(tokens[i]));
  // "500 G": o G depois de um número é unidade, não tamanho.
  const tamanho = indices.find((i) => TAMANHOS.has(tokens[i]) && !ehNumero(tokens[i - 1]));
  if (tamanho !== undefined) return { texto: tokens[tamanho], tipo: "Tamanho" };
  const cor = indices.find((i) => CORES.has(tokens[i]));
  if (cor !== undefined) return { texto: capitalizar(tokens[cor], 0), tipo: "Cor" };
  const medida = indices.find((i) => MEDIDA.test(tokens[i]));
  if (medida !== undefined) return { texto: tokens[medida].toLowerCase(), tipo: null };
  const restantes = indices.slice(0, 2).map((i) => capitalizar(tokens[i], 0));
  return { texto: restantes.join(" "), tipo: null };
}

/** Sugestão para os nomes dos produtos do grupo, na mesma ordem. Com menos de 2 produtos não há como comparar. */
export function sugerirGrupo(nomes: readonly string[]): SugestaoGrupo {
  if (nomes.length < 2) return { rotulos: nomes.map(() => ""), tipo: null, titulo: "" };
  const listas = nomes.map(tokensDe);
  const comuns = new Set(listas[0].filter((t) => listas.every((l) => l.includes(t))));
  const achados = listas.map((tokens) => achar(tokens, comuns));

  // Dois produtos com o mesmo nome de opção: deixa vazio para a equipe escolher (cada opção precisa de um nome só dela).
  const contagem = new Map<string, number>();
  for (const a of achados) contagem.set(a.texto.toLocaleLowerCase("pt-BR"), (contagem.get(a.texto.toLocaleLowerCase("pt-BR")) ?? 0) + 1);
  const rotulos = achados.map((a) => (a.texto && (contagem.get(a.texto.toLocaleLowerCase("pt-BR")) ?? 0) === 1 && a.texto.length <= 24 ? a.texto : ""));

  const tipos = new Set(achados.filter((a, i) => rotulos[i]).map((a) => a.tipo));
  const tipo = tipos.size === 1 && (tipos.has("Tamanho") || tipos.has("Cor")) ? ([...tipos][0] as TipoSugerido) : null;

  // Título: as palavras comuns a todos, na ordem do primeiro nome e sem repetir ("BABYSEC BABYSEC" vira uma só).
  const vistas = new Set<string>();
  const palavras = listas[0].filter((t) => comuns.has(t) && !ehNumero(t) && !vistas.has(t) && vistas.add(t));
  let titulo = palavras.map((t, i) => capitalizar(t, i)).join(" ");
  if (titulo.length > 60) titulo = titulo.slice(0, 60).replace(/\s+\S*$/, "");
  return { rotulos, tipo, titulo };
}
