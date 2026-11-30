# WebDecisor + PgFarma: modelo de dados organizado

Documento de referência do painel interno (`/interno/webdecisor`). Atualize quando uma regra mudar.

## 1. Fontes e donos de cada dado

Ambas as fontes ficam no banco `MCDados` do SERVER. Os IDs batem entre elas, então a fonte principal de cada campo é escolhida por conveniência e fica registrada aqui.

| Entidade | Fonte principal | Chave | Complemento (PgFarma) |
|---|---|---|---|
| Produto | WebDecisor `View_WebDecisor_Produto` | `ProdutoID` (= `CodigoProduto` da PgFarma) | laboratório, princípio ativo, categoria, estoque mínimo |
| Código de barras | WebDecisor `View_WebDecisor_ProdutoIdentificador` | `ProdutoID` | `View_PgFarma_CodigoBarras` (mesmo conjunto de códigos) |
| Venda | WebDecisor `View_WebDecisor_Venda` | `MovimentoID` (= `CodigoVenda` da PgFarma) | CMV, forma de pagamento, caixa, entregador, convênio |
| Cliente | WebDecisor `View_WebDecisor_Cliente` | `ClienteID` (= `CodigoCliente` da PgFarma) | data de nascimento, sexo, endereço |
| Compra | WebDecisor `View_WebDecisor_Compra` | `NotaFiscalId` + `ProdutoID` | — |
| Fornecedor | WebDecisor `View_WebDecisor_Fornecedor` | `FornecedorID` | — |
| Vendedor | WebDecisor `View_WebDecisor_Vendedor` | `VendedorID` | — |
| Loja | PgFarma `View_PgFarma_Empresa` | `CodigoLoja` | — |
| Estoque | WebDecisor `View_WebDecisor_Estoque` (saldo mais recente) | `ProdutoID` | estoque mínimo (PgFarma) |

**Dados que não saem do SERVER para o site:** custo, cliente, venda, compra, fornecedor, vendedor, funcionário e qualquer CPF/CNPJ. O catálogo público recebe só produto, código de barras, fabricante, grupo e estoque.

## 2. Regras de limpeza

1. **Devolução desconta da venda.** `VendaOuDevolucao = 'V'` é venda; `'D'` é devolução. O valor líquido do período é a soma das vendas menos as devoluções. Nas contagens, a devolução aparece como linha separada, com o contador próprio.
2. **Consumidor final é cliente padrão.** A venda com `ClienteID = 0` é atribuída ao cliente "Consumidor final" (código 0). Ele não tem CPF nem contato, então não entra em análises de recontato.
3. **Código de barras: sem código principal.** Um produto pode ter mais de um código. O painel mostra todos os códigos do produto, separados por vírgula. A chave de tudo (reposição, margem, estoque, vendas) é o `ProdutoID`, que não depende do código de barras.
   - Motivo: as views não trazem data de cadastro dos códigos, e a PgFarma também tem 231 produtos com mais de um código e nenhum campo de "principal". Nenhuma regra de escolha seria confiável.
   - Hoje há 231 produtos com mais de um código e 447 códigos repetidos entre produtos.
4. **Produto sem código de barras** (48 ativos) aparece na lista com o aviso "sem código". Não entra na lista de reposição por código, mas entra pelo código interno.
5. **Estoque negativo** (2 registros) é mostrado como alerta, sem ser corrigido automaticamente.
6. **CPF repetido** (4 casos) é mostrado como alerta para revisão manual.
7. **Princípio ativo vazio** (8.808 produtos) é esperado para itens que não são medicamento. Não é tratado como erro.
8. **Vendas com quantidade zero ou negativa na PgFarma** (46 linhas) devem ser conferidas com a loja antes de entrar em relatórios de quantidade.

## 3. Indicadores de qualidade (auditoria de 30/11/2026)

| Verificação | Resultado |
|---|---|
| Vendas com cliente identificado (12 meses) | 6,9% (5.553 de 80.444) |
| Vendas para consumidor final (12 meses) | 93,1% (74.891) |
| Devoluções (12 meses) | 14 |
| Produtos ativos sem código de barras | 48 |
| Produtos com mais de um código atual | 231 |
| Códigos de barras repetidos entre produtos | 447 |
| Clientes com CPF repetido | 4 |
| Estoque negativo | 2 |
| Custo zero ou nulo em produto ativo | 0 |
| Venda com valor zero ou negativo | 0 |
| Venda com data futura | 0 |
| CMV ausente na PgFarma | 0 |

## 4. Consequência para a campanha de recompra

O modelo de auditoria do projeto exige 40% ou mais das vendas com cliente identificado para liberar um teste de recompra. Hoje são 6,9%, então a campanha de recompra **não pode ser liberada** só com estes dados.

## 5. Pendências

- [ ] Obter a data de cadastro dos códigos de barras, para aplicar a regra do mais novo.
- [ ] Confirmar com a loja como a devolução é lançada no DMaster e no WebDecisor, para não contar duas vezes.
- [ ] Revisar os 4 CPFs repetidos.
- [ ] Revisar os 2 estoques negativos.
- [ ] Conferir as 46 linhas da PgFarma com quantidade zero ou negativa.
