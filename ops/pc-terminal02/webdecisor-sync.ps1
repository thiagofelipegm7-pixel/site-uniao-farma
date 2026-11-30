#requires -Version 5.1
<#
  webdecisor-sync.ps1 - le o WebDecisor (MCDados) e envia o pacote permitido ao Worker.

  Sem -Enviar: so le e mostra as contagens (nada sai do PC).
  Com -Enviar: POST /webdecisor com o token de envio (upload.sec, o mesmo do catalogo).

  Segredos DPAPI (mesmo usuario da tarefa):
    C:\ProgramData\UniaoFarmaSync\webdecisor.sec  (senha do user_WebDecisor)
    C:\ProgramData\UniaoFarmaSync\upload.sec      (token de envio, ja existente)
  Teste sem arquivo: $env:WEBDECISOR_SENHA = '...' (so para teste local).

  Nunca sai do PC: custo, cliente, venda, compra, fornecedor e SNGPC.
  O Worker tambem recusa esses campos (422), entao este filtro e uma segunda barreira.
#>
param(
    [switch]$Enviar,
    [string]$Servidor = '192.168.0.5,1666',
    [string]$Usuario = 'user_WebDecisor',
    [string]$BaseUrl = 'https://dmaster-catalogo.thiagofelipegm7.workers.dev',
    [string]$Loja = 'itacolomi'
)
$ErrorActionPreference = 'Stop'

$Dir        = 'C:\ProgramData\UniaoFarmaSync'
$WebSecFile = Join-Path $Dir 'webdecisor.sec'
$TokSecFile = Join-Path $Dir 'upload.sec'
$LogFile    = Join-Path $Dir 'webdecisor.log'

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

$senha = $env:WEBDECISOR_SENHA
if (-not $senha) { $senha = Get-PlainFromDpapi $WebSecFile }
$cs = "Server=$Servidor;Database=MCDados;User ID=$Usuario;Password=$senha;Connect Timeout=15;Encrypt=False;TrustServerCertificate=True"
$senha = $null

$mutex = New-Object System.Threading.Mutex($false, 'Global\UniaoFarmaSyncWebDecisor')
$haveLock = $false
try {
    $haveLock = $mutex.WaitOne(0)
    if (-not $haveLock) { 'outra execucao em andamento'; exit 0 }

    $conn = New-Object System.Data.SqlClient.SqlConnection $cs
    $conn.Open()
    try {
        $produtos    = Consulta $conn "SELECT ProdutoID, Descricao, Unidade, Codbarras, Ativo, ExtracaoFabricante_FabricanteID AS FabricanteID, ExtracaoFabricante_Nome AS Fabricante, ExtracaoProdutoGrupo_ProdutoGrupoID AS GrupoID, ExtracaoProdutoGrupo_Descricao AS Grupo, ExtracaoProdutoTipo_Descricao AS Tipo FROM dbo.View_WebDecisor_Produto WHERE Ativo = 1"
        $estoque     = Consulta $conn "SELECT e.ProdutoID, e.Qtde FROM (SELECT ProdutoID, Qtde, ROW_NUMBER() OVER (PARTITION BY ProdutoID ORDER BY DataID DESC) AS rn FROM dbo.View_WebDecisor_Estoque) e JOIN dbo.View_WebDecisor_Produto p ON p.ProdutoID = e.ProdutoID AND p.Ativo = 1 WHERE e.rn = 1"
        $codigos     = Consulta $conn "SELECT ProdutoID, Identificador FROM dbo.View_WebDecisor_ProdutoIdentificador WHERE Atual = 1 AND Ativo = 1"
        $fabricantes = Consulta $conn "SELECT FabricanteID, Descricao FROM dbo.View_WebDecisor_Fabricante WHERE Ativo = 1"
        $grupos      = Consulta $conn "SELECT ProdutoGrupoID, Descricao FROM dbo.View_WebDecisor_GrupoDeProduto WHERE Ativo = 1"
    } finally { $conn.Dispose() }

    $pacote = [ordered]@{
        loja = $Loja
        geradoEm = (Get-Date).ToString('s')
        produtos = $produtos
        estoque = $estoque
        codigos = $codigos
        fabricantes = $fabricantes
        grupos = $grupos
    }
    $resumo = "produtos=$($produtos.Count) estoque=$($estoque.Count) codigos=$($codigos.Count) fabricantes=$($fabricantes.Count) grupos=$($grupos.Count)"
    "Lido: $resumo"

    if (-not $Enviar) {
        'Modo teste: nada foi enviado. Use -Enviar para publicar.'
        Write-Log "TESTE $resumo"
        return
    }

    $tokPlain = Get-PlainFromDpapi $TokSecFile
    $json = $pacote | ConvertTo-Json -Depth 6 -Compress
    $inFile = Join-Path $env:TEMP ('ufs-wd-' + [guid]::NewGuid().ToString('N') + '.json')
    $outFile = Join-Path $env:TEMP ('ufs-wd-out-' + [guid]::NewGuid().ToString('N') + '.txt')
    try {
        [System.IO.File]::WriteAllText($inFile, $json, (New-Object System.Text.UTF8Encoding($false)))
        $codeTxt = & curl.exe -sS --ipv4 --http1.1 -X POST ($BaseUrl + '/webdecisor') `
            -H ('Authorization: Bearer ' + $tokPlain) -H 'Content-Type: application/json' `
            --data-binary ('@' + $inFile) --max-time 120 -o $outFile -w '%{http_code}'
        if ($LASTEXITCODE -ne 0) { throw "curl falhou (codigo $LASTEXITCODE)" }
        $code = [int]$codeTxt
        $corpo = if (Test-Path -LiteralPath $outFile) { Get-Content -LiteralPath $outFile -Raw } else { '' }
        if ($code -lt 200 -or $code -ge 300) { throw "HTTP $code $corpo" }
        "Enviado: HTTP $code $corpo"
        Write-Log "ENVIADO $resumo"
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
