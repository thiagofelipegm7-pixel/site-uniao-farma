#requires -Version 5.1
<#
  webdecisor-interno.ps1 - envia clientes, vendas (12 meses) e SNGPC ao painel interno.

  Destino: POST /webdecisor/interno (token de envio). Nunca vai para o catalogo publico.
  CPF e CRM sao mascarados DENTRO da consulta: o numero completo nao sai do banco.

  Sem -Enviar: so le e mostra as contagens.
  Com -Enviar: envia.

  Segredos (mesmo usuario da tarefa): webdecisor.sec e upload.sec em C:\ProgramData\UniaoFarmaSync.
  Teste sem arquivo: $env:WEBDECISOR_SENHA = '...'
#>
param(
    [switch]$Enviar,
    [string]$Servidor = '192.168.0.5,1666',
    [string]$Usuario = 'user_WebDecisor',
    [string]$BaseUrl = 'https://dmaster-catalogo.thiagofelipegm7.workers.dev',
    [string]$Loja = 'itacolomi',
    [int]$MesesVendas = 12
)
$ErrorActionPreference = 'Stop'

$Dir        = 'C:\ProgramData\UniaoFarmaSync'
$WebSecFile = Join-Path $Dir 'webdecisor.sec'
$TokSecFile = Join-Path $Dir 'upload.sec'
$LogFile    = Join-Path $Dir 'webdecisor-interno.log'

function Get-PlainFromDpapi([string]$path) {
    $enc = (Get-Content -LiteralPath $path -Raw).Trim()
    $secure = ConvertTo-SecureString -String $enc
    $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Write-Log([string]$linha) {
    try {
        if (-not (Test-Path -LiteralPath $Dir)) { New-Item -ItemType Directory -Force -Path $Dir | Out-Null }
        Add-Content -LiteralPath $LogFile -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $linha) -Encoding UTF8
    } catch { }
}

function Consulta([System.Data.SqlClient.SqlConnection]$conn, [string]$sql) {
    $cmd = $conn.CreateCommand(); $cmd.CommandText = $sql; $cmd.CommandTimeout = 300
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

$senha = $env:WEBDECISOR_SENHA
if (-not $senha) { $senha = Get-PlainFromDpapi $WebSecFile }
$cs = "Server=$Servidor;Database=MCDados;User ID=$Usuario;Password=$senha;Connect Timeout=15;Encrypt=False;TrustServerCertificate=True"
$senha = $null

$mutex = New-Object System.Threading.Mutex($false, 'Global\UniaoFarmaSyncWebDecisorInterno')
$haveLock = $false
try {
    $haveLock = $mutex.WaitOne(0)
    if (-not $haveLock) { 'outra execucao em andamento'; exit 0 }

    $conn = New-Object System.Data.SqlClient.SqlConnection $cs
    $conn.Open()
    try {
        # CPF e CRM so saem mascarados: os dois ultimos digitos.
        # Clientes: todos (ativos e inativos). Campo Ativo vai junto para o painel separar.
        $clientes = Consulta $conn "SELECT ClienteID, Nome, '***' + RIGHT(REPLACE(REPLACE(REPLACE(ISNULL(CPF,''),'.',''),'-',''),' ',''), 2) AS CPFMascarado, Cidade, Estado, Telefone, Email, Ativo FROM dbo.View_WebDecisor_Cliente"
        $vendas = Consulta $conn "SELECT MovimentoID, ProdutoId, ClienteID, VendedorID, CupomID, Data, Qtde, ValorBruto, ValorLiquido, ValorCusto, VendaOuDevolucao FROM dbo.View_WebDecisor_Venda WHERE Data >= DATEADD(month, -$MesesVendas, GETDATE())"
        $sngpc = Consulta $conn "SELECT SNGPCID, ProdutoId, CupomID, '***' + RIGHT(REPLACE(ISNULL(CRM,''),' ',''), 2) AS CRMMascarado, TipoPrescricao, Descricao, QtdePrescricao, DataPrescricao FROM dbo.View_WebDecisor_VendaSNGPC"
        # Produtos com custo (uso interno): só os ativos. Os ~63 mil inativos estouravam o limite do Worker (erro 1102).
        $produtos = Consulta $conn "SELECT ProdutoID, Descricao, Codbarras, Unidade, Ativo, CustoUnitario, CustoMedio, ExtracaoFabricante_Nome AS Fabricante, ExtracaoProdutoGrupo_Descricao AS Grupo FROM dbo.View_WebDecisor_Produto WHERE Ativo = 1"
        # Compras dos ultimos 12 meses (mesmo periodo das vendas). Chave da NF-e fica de fora.
        $compras = Consulta $conn "SELECT NotaFiscalId, ProdutoID, FornecedorID, Data, Qtde, ValorBruto, ValorLiquido, ValorCusto, ValorST, ValorDespesa, CompraOuDevolucao, Status FROM dbo.View_WebDecisor_Compra WHERE Data >= DATEADD(month, -$MesesVendas, GETDATE())"
        $fornecedores = Consulta $conn "SELECT FornecedorID, NomeFantasia, RazaoSocial, CNPJ, Cidade, UF, Email, Ativo FROM dbo.View_WebDecisor_Fornecedor"
        # Vendedores: CPF mascarado na propria consulta.
        $vendedores = Consulta $conn "SELECT VendedorID, Nome, '***' + RIGHT(REPLACE(REPLACE(REPLACE(ISNULL(Cpf,''),'.',''),'-',''),' ',''), 2) AS CPFMascarado, Email, Ativo FROM dbo.View_WebDecisor_Vendedor"
        # Todos os codigos de barras atuais de cada produto (sem escolher um principal).
        $codigos = Consulta $conn "SELECT ProdutoID, Identificador FROM dbo.View_WebDecisor_ProdutoIdentificador WHERE Atual = 1 AND Ativo = 1"
    } finally { $conn.Dispose() }

    # PgFarma: so os campos extras. Ligacao por codigo: ProdutoID=CodigoProduto, MovimentoID=CodigoVenda, ClienteID=CodigoCliente.
    # CPF/CNPJ da PgFarma NAO e lido. Senha: PGFARMA_SENHA (teste) ou pgfarma.sec (DPAPI, producao).
    $senhaPg = $env:PGFARMA_SENHA
    if (-not $senhaPg) { $senhaPg = Get-PlainFromDpapi (Join-Path $Dir 'pgfarma.sec') }
    $csPg = "Server=$Servidor;Database=MCDados;User ID=user_PgFarma;Password=$senhaPg;Connect Timeout=15;Encrypt=False;TrustServerCertificate=True"
    $senhaPg = $null
    $connPg = New-Object System.Data.SqlClient.SqlConnection $csPg
    $connPg.Open()
    try {
        $prodPg = Consulta $connPg "SELECT p.CodigoProduto, p.NomeLaboratorio, p.PrincipioAtivo, p.NomeCategoria, e.QtdEstoqueMinimo FROM dbo.View_PgFarma_Produtos p LEFT JOIN (SELECT CodigoProduto, MAX(QtdEstoqueMinimo) AS QtdEstoqueMinimo FROM dbo.View_PgFarma_Estoque GROUP BY CodigoProduto) e ON e.CodigoProduto = p.CodigoProduto"
        $vendasPg = Consulta $connPg "SELECT CodigoVenda, VlrCMV, FormaPagamento, CodigoCaixa, NomeEntregador, NomePbm FROM dbo.View_PgFarma_Vendas WHERE DataVenda >= DATEADD(month, -$MesesVendas, GETDATE())"
        $clientesPg = Consulta $connPg "SELECT CodigoCliente, DataNascimento, Sexo, Endereco, Numero, Bairro, Cidade, Estado, Cep FROM dbo.View_PgFarma_Clientes"
        $lojas = Consulta $connPg "SELECT CodigoLoja, NomeLoja, RazaoSocial, CNPJ, Endereco, Numero, Bairro, Cidade, Estado, Cep FROM dbo.View_PgFarma_Empresa"
    } finally { $connPg.Dispose() }

    $mapaProd = @{}; foreach ($p in $prodPg) { $mapaProd[[string]$p['CodigoProduto']] = $p }
    foreach ($p in $produtos) {
        $x = $mapaProd[[string]$p['ProdutoID']]
        if ($x) { $p['Laboratorio'] = $x['NomeLaboratorio']; $p['PrincipioAtivo'] = $x['PrincipioAtivo']; $p['Categoria'] = $x['NomeCategoria']; $p['EstoqueMinimo'] = $x['QtdEstoqueMinimo'] }
    }
    $mapaVenda = @{}; foreach ($v in $vendasPg) { $mapaVenda[[string]$v['CodigoVenda']] = $v }
    foreach ($v in $vendas) {
        $x = $mapaVenda[[string]$v['MovimentoID']]
        if ($x) { $v['CMV'] = $x['VlrCMV']; $v['FormaPagamento'] = $x['FormaPagamento']; $v['Caixa'] = $x['CodigoCaixa']; $v['Entregador'] = $x['NomeEntregador']; $v['Convenio'] = $x['NomePbm'] }
    }
    $mapaCli = @{}; foreach ($c in $clientesPg) { $mapaCli[[string]$c['CodigoCliente']] = $c }
    foreach ($c in $clientes) {
        $x = $mapaCli[[string]$c['ClienteID']]
        if ($x) {
            $c['DataNascimento'] = $x['DataNascimento']; $c['Sexo'] = $x['Sexo']
            $c['Endereco'] = (@($x['Endereco'], $x['Numero'], $x['Bairro'], $x['Cidade'], $x['Estado']) | Where-Object { $_ }) -join ', '
        }
    }

    $pacote = [ordered]@{
        loja = $Loja
        geradoEm = (Get-Date).ToString('s')
        clientes = $clientes
        vendas = $vendas
        sngpc = $sngpc
        produtos = $produtos
        compras = $compras
        fornecedores = $fornecedores
        vendedores = $vendedores
        lojas = $lojas
        codigos = $codigos
    }
    $resumo = "clientes=$($clientes.Count) vendas=$($vendas.Count) sngpc=$($sngpc.Count) produtos=$($produtos.Count) compras=$($compras.Count) fornecedores=$($fornecedores.Count) vendedores=$($vendedores.Count)"
    "Lido: $resumo"

    if (-not $Enviar) {
        'Modo teste: nada foi enviado. Use -Enviar para publicar.'
        Write-Log "TESTE $resumo"
        return
    }

    $tokPlain = Get-PlainFromDpapi $TokSecFile
    $json = $pacote | ConvertTo-Json -Depth 6 -Compress
    $inFile = Join-Path $env:TEMP ('ufs-wdi-' + [guid]::NewGuid().ToString('N') + '.json')
    $outFile = Join-Path $env:TEMP ('ufs-wdi-out-' + [guid]::NewGuid().ToString('N') + '.txt')
    try {
        [System.IO.File]::WriteAllText($inFile, $json, (New-Object System.Text.UTF8Encoding($false)))
        $codeTxt = & curl.exe -sS --ipv4 --http1.1 -X POST ($BaseUrl + '/webdecisor/interno') `
            -H ('Authorization: Bearer ' + $tokPlain) -H 'Content-Type: application/json' `
            --data-binary ('@' + $inFile) --max-time 300 -o $outFile -w '%{http_code}'
        if ($LASTEXITCODE -ne 0) { throw "curl falhou (codigo $LASTEXITCODE)" }
        $code = [int]$codeTxt
        $corpo = if (Test-Path -LiteralPath $outFile) { Get-Content -LiteralPath $outFile -Raw } else { '' }
        if ($code -lt 200 -or $code -ge 300) { throw "HTTP $code $corpo" }
        "Enviado: HTTP $code $corpo"
        Write-Log "ENVIADO $resumo"
        # Conferência: queda de mais de 10% numa contagem em relação ao envio anterior.
        $resposta = $corpo | ConvertFrom-Json
        if ($resposta.alertas -and $resposta.alertas.Count -gt 0) {
            foreach ($a in $resposta.alertas) {
                $msg = "ALERTA queda em $($a.grupo): antes $($a.anterior), agora $($a.atual). Confira a origem antes de usar os dados."
                Write-Host $msg -ForegroundColor Yellow
                Write-Log $msg
            }
        }
    } finally {
        Remove-Item -LiteralPath $inFile, $outFile -ErrorAction SilentlyContinue
        $tokPlain = $null
    }
}
catch {
    Write-Log ('ERRO ' + $_.Exception.Message)
    throw
}
finally {
    if ($haveLock) { $mutex.ReleaseMutex() | Out-Null }
    $mutex.Dispose()
}
