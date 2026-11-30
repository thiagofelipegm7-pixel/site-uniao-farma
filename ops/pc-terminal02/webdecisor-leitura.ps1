#requires -Version 5.1
<#
  webdecisor-leitura.ps1 - leitura somente, sem envio (dry run).

  Le as views do WebDecisor no MCDados e monta o pacote que o site pode receber:
    - Produto (sem custo), grupo, fabricante, identificador de codigo de barras e estoque atual.
  NAO sai do PC: custo, cliente (CPF, endereco), venda, compra, fornecedor e SNGPC.
  Esses ficam para o painel interno, que sera uma etapa separada.

  Uso (somente teste):  $env:WEBDECISOR_SENHA = '...'; powershell -File webdecisor-leitura.ps1
  A senha vem de variavel de ambiente nesta fase. Em producao, vai para um arquivo DPAPI (webdecisor.sec).
#>
param(
    [string]$Servidor = '192.168.0.5,1666',
    [string]$Usuario = 'user_WebDecisor',
    [string]$Saida = (Join-Path $env:TEMP 'webdecisor-pacote.json')
)
$ErrorActionPreference = 'Stop'

$senha = $env:WEBDECISOR_SENHA
if (-not $senha) { throw 'Defina WEBDECISOR_SENHA antes de rodar (somente teste).' }
$cs = "Server=$Servidor;Database=MCDados;User ID=$Usuario;Password=$senha;Connect Timeout=15;Encrypt=False;TrustServerCertificate=True"

function Consulta([System.Data.SqlClient.SqlConnection]$conn, [string]$sql) {
    $cmd = $conn.CreateCommand(); $cmd.CommandText = $sql; $cmd.CommandTimeout = 120
    $rd = $cmd.ExecuteReader()
    $lista = New-Object System.Collections.ArrayList
    $nomes = for ($i = 0; $i -lt $rd.FieldCount; $i++) { $rd.GetName($i) }
    while ($rd.Read()) {
        $linha = [ordered]@{}
        for ($i = 0; $i -lt $nomes.Count; $i++) {
            $v = $rd.GetValue($i)
            if ($v -is [System.DBNull]) { $v = $null }
            elseif ($v -is [string]) { $v = $v.Trim() }
            elseif ($v -is [decimal] -or $v -is [single]) { $v = [double]$v }
            elseif ($v -is [datetime]) { $v = $v.ToString('s') }
            $linha[$nomes[$i]] = $v
        }
        [void]$lista.Add($linha)
    }
    $rd.Close()
    return ,$lista
}

$conn = New-Object System.Data.SqlClient.SqlConnection $cs
$conn.Open()
try {
    # Produto: sem CustoUnitario e CustoMedio (margem e custo nao vao ao site).
    $produtos = Consulta $conn "SELECT ProdutoID, Descricao, Unidade, Codbarras, Ativo, ExtracaoFabricante_FabricanteID AS FabricanteID, ExtracaoFabricante_Nome AS Fabricante, ExtracaoProdutoGrupo_ProdutoGrupoID AS GrupoID, ExtracaoProdutoGrupo_Descricao AS Grupo, ExtracaoProdutoTipo_Descricao AS Tipo FROM dbo.View_WebDecisor_Produto WHERE Ativo = 1"
    # Estoque: a quantidade mais recente de cada produto.
    $estoque = Consulta $conn "SELECT e.ProdutoID, e.Qtde FROM (SELECT ProdutoID, Qtde, ROW_NUMBER() OVER (PARTITION BY ProdutoID ORDER BY DataID DESC) AS rn FROM dbo.View_WebDecisor_Estoque) e JOIN dbo.View_WebDecisor_Produto p ON p.ProdutoID = e.ProdutoID AND p.Ativo = 1 WHERE e.rn = 1"
    # Identificadores (codigos de barras) atuais.
    $codigos = Consulta $conn "SELECT ProdutoID, Identificador FROM dbo.View_WebDecisor_ProdutoIdentificador WHERE Atual = 1 AND Ativo = 1"
    $fabricantes = Consulta $conn "SELECT FabricanteID, Descricao FROM dbo.View_WebDecisor_Fabricante WHERE Ativo = 1"
    $grupos = Consulta $conn "SELECT ProdutoGrupoID, Descricao FROM dbo.View_WebDecisor_GrupoDeProduto WHERE Ativo = 1"
}
finally { $conn.Dispose() }

$pacote = [ordered]@{
    geradoEm = (Get-Date).ToString('s')
    produtos = $produtos
    estoque = $estoque
    codigos = $codigos
    fabricantes = $fabricantes
    grupos = $grupos
}
$pacote | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $Saida -Encoding UTF8

"Produtos ativos : $($produtos.Count)"
"Com estoque     : $($estoque.Count)"
"Codigos atuais  : $($codigos.Count)"
"Fabricantes     : $($fabricantes.Count)"
"Grupos          : $($grupos.Count)"
"Arquivo local (nao enviado): $Saida"
