# Estudo: o que faz um painel de separação realmente útil e muito fácil de usar

**Para quem:** quem usa a tela `/interno/separacao` (a equipe das lojas que separa e despacha os pedidos).
**Origem:** pesquisa na web em 04/12/2026 + o que já aprendemos ajustando a tela.
**Aviso:** as fontes são em boa parte de fornecedores (Scandit, Zebra etc.) e de blogs. Os números abaixo não foram verificados por IA. Tratar como direção, não como garantia. A própria busca achou pouca pesquisa acadêmica sobre o desenho de telas de separação.

## 1. Em uma frase

Um bom painel mostra **uma coisa por vez**, deixa o **caminho comum a um toque**, **impede o erro** antes de ele acontecer e trata **falta e substituição** como parte normal do trabalho, não como exceção escondida.

## 2. Princípios (com a fonte que sustenta cada um)

| # | Princípio | O que significa na prática | Fonte |
| --- | --- | --- | --- |
| 1 | Só o que importa agora | A tela mostra o pedido e o item da vez. Menos informação, menos carga mental. | [Dynamics Mobile](https://www.dynamicsmobile.com/insights/new-insight-12) |
| 2 | Avançar sozinho | Depois de confirmar, a tela passa para o próximo passo. Cada toque a menos é tempo e erro a menos. | [Dynamics Mobile](https://www.dynamicsmobile.com/insights/new-insight-12) |
| 3 | Item claro | Foto ou nome completo, localização em destaque, quantidade em botão grande. | [Cleverence](https://www.cleverence.com/amp/articles/for-business/how-to-be-a-better-warehouse-picker-4827/) |
| 4 | Validação que bloqueia o erro comum | Aviso de item errado, de quantidade diferente e de confirmação duplicada. | [Scandit](https://www.scandit.com/blog/step-by-step-guide-intuitive-order-picking-app) |
| 5 | Resposta rápida | Tela lenta faz a equipe criar atalhos próprios, e atalho vira erro. | [Cleverence](https://www.cleverence.com/amp/articles/for-business/how-to-be-a-better-warehouse-picker-4827/) |
| 6 | Alvos grandes, perto da atenção | Botão frequente fica perto de onde o olho já está. Alvo maior é acertado mais rápido. | [Nielsen Norman Group](https://nngroup.com/articles/fitts-law), [Laws of UX](https://lawsofux.com/fittss-law/index.md) |
| 7 | Poucas escolhas por tela | Quanto menos opções ao mesmo tempo, mais rápida a decisão (lei de Hick). A busca não trouxe fonte específica para isso. | princípio geral, sem fonte própria |
| 8 | Conferência de verdade, não de fachada | Conferir cada unidade, não só uma por pedido, reduziu muito mais erro. Quando a equipe cria atalho, o ganho some. | [Poon et al., 2006](https://scholars.duke.edu/individual/pub1111719), [Comissão Australiana](https://www.safetyandquality.gov.au/sites/default/files/migrated/Barcoding-and-other-scanning-technologies-to-improve-medication-safety-in-hospitals.pdf) |
| 9 | Falta e substituição tratadas de frente | Quem separa precisa de um caminho curto: substituir, tirar o item ou avisar o cliente. Nenhuma dessas saídas é boa; por isso a tela deve deixar a escolha fácil e registrada. | [Baymard](https://baymard.com/blog/grocery-substitutions), [Deliveroo](https://help.deliveroo.com/en/articles/6840244-how-to-use-the-deliveroo-order-picker-retail-partners-only) |
| 10 | Estoque do sistema não é prova | O número do sistema é só o último que ele conhece. A prateleira manda. | [Baymard](https://baymard.com/blog/grocery-substitutions) (resumo do guia de fornecedor) |

### Números citados nas fontes (direção, não garantia)

- Conferir **cada dose** reduziu os erros de dispensação em cerca de **60%** em relação a conferir só uma por pedido ([Poon et al., 2006](https://scholars.duke.edu/individual/pub1111719)).
- Um hospital do Reino Unido relatou erros evitados caindo de **0,78% para 0,19%**, com cerca de **5 segundos a menos por item** ([GS1 UK](https://www.gs1.org/sites/default/files/05._global_conference_poster_-_healthcare_gs1_uk.pdf)).
- Em outro estudo, a leitura por código de barras de técnicos **pegou mais erros** que a conferência visual de farmacêuticos ([Wang et al., 2016](https://psnet.ahrq.gov/issue/comparison-barcode-scanning-pharmacy-technicians-and-pharmacists-visual-checks-final-product)).

Esses estudos são de hospitais e de dispensação, não de separação de pedido de loja online. Servem como indício, não como prova para o nosso caso.

## 3. O que isso muda para a União Farma

Contexto: farmácia, pedido pequeno (poucos itens), quase tudo entrega, equipe que atende balcão ao mesmo tempo, e regras legais (R-05, R-06, R-07, R-08).

### Já feito
- Uma ordem por vez, a mais antiga primeiro.
- Botão "Marcar separado" por item e contador "2 de 5 itens separados".
- Cartão enxuto, sem resumo, sem filtro de modo, sem selos repetidos.
- Forma de pagamento na etiqueta ("Só Entregar", sem "Não informado").
- Animação curta de troca de cartão (respeita `prefers-reduced-motion`).

### Lacunas, por valor para a equipe

1. **Falta e substituição** (princípio 9). Hoje a tela não permite marcar "Em falta" nem "Substituído". É a maior lacuna: separar sem poder registrar a exceção empurra a equipe para o WhatsApp e some o registro.
2. **Padrões preenchidos** (princípio 2). "Responsável pela separação" lembrado do último uso; "Próxima etapa" já sugerida.
3. **Conferência com leitor de código de barras** (princípio 8). É a medida com mais evidência na farmácia. Exige o código de barras (EAN) de cada produto no catálogo. Não analisamos se o catálogo já tem esse dado.
4. **Persistir a forma de pagamento** (rastreabilidade). Hoje ela só vai para a etiqueta; precisa de coluna no banco e ajuste na API `/api/interno/logistica`.
5. **Pedido antigo bloqueando a fila** (#KXGQ de 18/11). Regra para "pular" ou resolver pedido parado, senão a ordem por vez trava.
6. **Botão de menu flutuante cobrindo o título no celular** (global).

### Restrições que não podem ser perdidas
- Acessibilidade AAA: alvos de 48 px, contraste 7:1, foco visível, teclado completo (A-01, A-07, A-08, A-10).
- Sem cinza, sem borda, uma ação dominante por tela (CLAUDE.md, CORES.md, COR-13).
- Item de receita e controlado visível sem abrir nada, sem promover medicamento (R-05, R-06, R-07).

## 4. Como transformar este estudo em decisão (teste com a equipe)

A pesquisa de fornecedores diz pouco sobre o uso real. O que mais vale aqui é **observar a equipe**:

1. **Cronometrar 10 pedidos reais** na tela atual: tempo total, toques por pedido, onde parou.
2. **Perguntar a quem separa** (por loja: Fátima, Nações Unidas, Itacolomi): "Qual passo você mais faz no WhatsApp em vez de na tela?" e "O que você pula?".
3. **Contar as exceções**: de 100 pedidos, quantos tiveram falta ou substituição. Se for 1 em 10, o princípio 9 vale tanto quanto a velocidade.
4. **Medir erros que chegam ao cliente** (item trocado, falta sem aviso) antes e depois de cada mudança.
5. **Testar no aparelho de verdade** (celular e tela da loja), com a pessoa de pé e com a mão ocupada.

### Perguntas em aberto
- A equipe separa no celular, no computador do balcão ou nos dois?
- Quem separa é farmacêutico, balconista ou entregador? Isso muda quem confere (R-03, R-08).
- Os produtos têm código de barras no catálogo?
- Qual o tempo-alvo por pedido?

## 5. Lacunas desta pesquisa

- Pouca pesquisa acadêmica sobre o desenho de telas de separação; as fontes de desenho são de fornecedores.
- Nada sobre "uma tarefa por vez" como padrão de interface com fonte própria.
- Nada sobre separação em farmácia de varejo online, só dispensação hospitalar.
- Para evidência melhor, buscar em periódicos de ergonomia (*Applied Ergonomics*) por "pick-by-vision", "pick-by-voice" e usabilidade de separação.
