#Requires -Version 5.1
<#
  Ponte DMaster PDV — União Farma Sabará
  Servidor local (127.0.0.1:47821) que recebe os itens do painel /interno/separacao
  e digita os códigos de barras na janela do DMaster PDV com travas de segurança.
#>

[CmdletBinding()]
param(
  [int]$Porta = 47821
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms

Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class PonteWin32 {
  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool SetForegroundWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  [DllImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern short GetAsyncKeyState(int vKey);

  public const int SW_RESTORE = 9;
  public const int VK_ESCAPE = 0x1B;
}
"@

$PastaBase = Split-Path -Parent $MyInvocation.MyCommand.Path
$ArquivoConfig = Join-Path $PastaBase "config.json"

function Novo-TokenLocal {
  $bytes = New-Object byte[] 12
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return ([System.BitConverter]::ToString($bytes) -replace "-", "").ToLowerInvariant()
}

function Carregar-Config {
  $padrao = [ordered]@{
    token = Novo-TokenLocal
    filtroJanela = "DMaster"
    modoQuantidade = "repetir"
    atrasoEntreItensMs = 280
    atrasoFocoMs = 380
  }
  if (Test-Path -LiteralPath $ArquivoConfig) {
    try {
      $lido = Get-Content -LiteralPath $ArquivoConfig -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($lido.token) { $padrao.token = [string]$lido.token }
      if ($null -ne $lido.filtroJanela -and ([string]$lido.filtroJanela).Trim()) { $padrao.filtroJanela = ([string]$lido.filtroJanela).Trim() }
      if ($lido.modoQuantidade -in @("repetir", "multiplicador_x", "multiplicador_asterisco")) { $padrao.modoQuantidade = [string]$lido.modoQuantidade }
      if ($lido.atrasoEntreItensMs -as [int]) { $padrao.atrasoEntreItensMs = [Math]::Max(100, [Math]::Min(2000, [int]$lido.atrasoEntreItensMs)) }
      if ($lido.atrasoFocoMs -as [int]) { $padrao.atrasoFocoMs = [Math]::Max(150, [Math]::Min(2000, [int]$lido.atrasoFocoMs)) }
    } catch {
      Write-Warning "Não foi possível ler config.json; recriando configuração padrão."
    }
  }
  ($padrao | ConvertTo-Json -Depth 4) | Set-Content -LiteralPath $ArquivoConfig -Encoding UTF8
  return $padrao
}

function Salvar-Config($cfg) {
  ($cfg | ConvertTo-Json -Depth 4) | Set-Content -LiteralPath $ArquivoConfig -Encoding UTF8
}

function Origem-Permitida([string]$origem) {
  if ([string]::IsNullOrWhiteSpace($origem)) { return $false }
  if ($origem -eq "https://xn--uniofarmasabar-8gbu.com.br") { return $true }
  if ($origem -eq "https://www.xn--uniofarmasabar-8gbu.com.br") { return $true }
  if ($origem -eq "https://uniaofarmasabara.com.br") { return $true }
  if ($origem -eq "https://www.uniaofarmasabara.com.br") { return $true }
  if ($origem -match "^https://[a-z0-9-]+\.pages\.dev$") { return $true }
  if ($origem -match "^https://[a-z0-9.-]+\.workers\.dev$") { return $true }
  if ($origem -match "^http://(localhost|127\.0\.0\.1)(:\d+)?$") { return $true }
  return $false
}

function Listar-JanelasAbertas {
  $lista = @()
  foreach ($proc in (Get-Process | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero -and -not [string]::IsNullOrWhiteSpace($_.MainWindowTitle) })) {
    $lista += [ordered]@{
      pid = $proc.Id
      processo = $proc.ProcessName
      titulo = $proc.MainWindowTitle
      handle = $proc.MainWindowHandle.ToInt64()
    }
  }
  return $lista
}

function Encontrar-JanelaDMaster([string]$filtro) {
  if ([string]::IsNullOrWhiteSpace($filtro)) { return $null }
  $termo = $filtro.Trim().ToLowerInvariant()
  $janelas = Listar-JanelasAbertas
  foreach ($j in $janelas) {
    if ($j.titulo.ToLowerInvariant().Contains($termo) -or $j.processo.ToLowerInvariant().Contains($termo)) {
      return $j
    }
  }
  return $null
}

function Esc-Pressionado {
  return (([PonteWin32]::GetAsyncKeyState([PonteWin32]::VK_ESCAPE) -band 0x8000) -ne 0)
}

function Enviar-RespostaJson($res, [int]$status, $objeto, [string]$origem) {
  $res.StatusCode = $status
  $res.ContentType = "application/json; charset=utf-8"
  $res.Headers["Cache-Control"] = "no-store"
  if (Origem-Permitida $origem) {
    $res.Headers["Access-Control-Allow-Origin"] = $origem
    $res.Headers["Vary"] = "Origin"
    $res.Headers["Access-Control-Allow-Private-Network"] = "true"
  }
  $json = $objeto | ConvertTo-Json -Depth 6 -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($json)
  $res.ContentLength64 = $bytes.Length
  $res.OutputStream.Write($bytes, 0, $bytes.Length)
  $res.OutputStream.Close()
}

$Config = Carregar-Config
$Ocupado = $false
$Prefixo = "http://127.0.0.1:$Porta/"

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefixo)
$Listener.Start()

Clear-Host
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  PONTE DMASTER PDV - UNIAO FARMA SABARA (ATIVA)" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Endereco local : $Prefixo" -ForegroundColor Green
Write-Host "  Chave da ponte : $($Config.token)" -ForegroundColor Yellow
Write-Host "  Janela alvo    : $($Config.filtroJanela)" -ForegroundColor White
Write-Host "  Modo qtd       : $($Config.modoQuantidade)" -ForegroundColor White
Write-Host ""
Write-Host "  1. No navegador, abra /interno/separacao -> Ajustes." -ForegroundColor Gray
Write-Host "  2. Cole a Chave da ponte acima e clique em Testar conexao." -ForegroundColor Gray
Write-Host "  3. Mantenha esta janela minimizada enquanto usar o balcao." -ForegroundColor Gray
Write-Host "  4. Durante um lancamento, aperte ESC a qualquer momento para parar." -ForegroundColor Gray
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""

try {
  while ($Listener.IsListening) {
    $ctx = $Listener.GetContext()
    $req = $ctx.Request
    $res = $ctx.Response
    $origem = $req.Headers["Origin"]
    $metodo = $req.HttpMethod
    $caminho = $req.Url.AbsolutePath

    try {
      # CORS + Private Network Access preflight
      if ($metodo -eq "OPTIONS") {
        if (Origem-Permitida $origem) {
          $res.Headers["Access-Control-Allow-Origin"] = $origem
          $res.Headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
          $res.Headers["Access-Control-Allow-Headers"] = "Content-Type, X-Ponte-Token"
          $res.Headers["Access-Control-Allow-Private-Network"] = "true"
          $res.Headers["Vary"] = "Origin"
          $res.StatusCode = 204
        } else {
          Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Bloqueado OPTIONS de origem: $origem" -ForegroundColor Red
          $res.StatusCode = 403
        }
        $res.OutputStream.Close()
        continue
      }

      if ($origem -and -not (Origem-Permitida $origem)) {
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Bloqueado $metodo de origem: $origem" -ForegroundColor Red
        Enviar-RespostaJson $res 403 @{ ok = $false; erro = "origem_nao_permitida" } ""
        continue
      }

      # GET /status (nao exige token para o painel saber que a ponte esta rodando)
      if ($metodo -eq "GET" -and $caminho -eq "/status") {
        $janela = Encontrar-JanelaDMaster $Config.filtroJanela
        $tokenInformado = $req.Headers["X-Ponte-Token"]
        $autenticado = ($tokenInformado -eq $Config.token)
        Enviar-RespostaJson $res 200 @{
          ok = $true
          versao = "1.0.0"
          autenticado = $autenticado
          ocupado = $Ocupado
          filtroJanela = $Config.filtroJanela
          modoQuantidade = $Config.modoQuantidade
          atrasoEntreItensMs = $Config.atrasoEntreItensMs
          janelaEncontrada = ($null -ne $janela)
          tituloJanela = if ($janela) { $janela.titulo } else { $null }
          processoJanela = if ($janela) { $janela.processo } else { $null }
        } $origem
        continue
      }

      # Daqui para baixo, exige token valido
      if ($req.Headers["X-Ponte-Token"] -ne $Config.token) {
        Enviar-RespostaJson $res 401 @{ ok = $false; erro = "chave_invalida" } $origem
        continue
      }

      if ($metodo -eq "GET" -and $caminho -eq "/janelas") {
        $janelas = Listar-JanelasAbertas
        Enviar-RespostaJson $res 200 @{ ok = $true; janelas = $janelas } $origem
        continue
      }

      if ($metodo -eq "POST" -and $caminho -eq "/config") {
        $leitor = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
        $corpoTexto = $leitor.ReadToEnd()
        $leitor.Close()
        $dados = $corpoTexto | ConvertFrom-Json
        if ($dados.filtroJanela -and ([string]$dados.filtroJanela).Trim()) {
          $Config.filtroJanela = ([string]$dados.filtroJanela).Trim().Substring(0, [Math]::Min(80, ([string]$dados.filtroJanela).Trim().Length))
        }
        if ($dados.modoQuantidade -in @("repetir", "multiplicador_x", "multiplicador_asterisco")) {
          $Config.modoQuantidade = [string]$dados.modoQuantidade
        }
        if ($dados.atrasoEntreItensMs -as [int]) {
          $Config.atrasoEntreItensMs = [Math]::Max(100, [Math]::Min(2000, [int]$dados.atrasoEntreItensMs))
        }
        Salvar-Config $Config
        $janela = Encontrar-JanelaDMaster $Config.filtroJanela
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Config atualizada: janela='$($Config.filtroJanela)' modo='$($Config.modoQuantidade)' atraso=$($Config.atrasoEntreItensMs)ms" -ForegroundColor DarkCyan
        Enviar-RespostaJson $res 200 @{
          ok = $true
          filtroJanela = $Config.filtroJanela
          modoQuantidade = $Config.modoQuantidade
          atrasoEntreItensMs = $Config.atrasoEntreItensMs
          janelaEncontrada = ($null -ne $janela)
          tituloJanela = if ($janela) { $janela.titulo } else { $null }
        } $origem
        continue
      }

      if ($metodo -eq "POST" -and $caminho -eq "/lancar") {
        if ($Ocupado) {
          Enviar-RespostaJson $res 409 @{ ok = $false; erro = "ponte_ocupada" } $origem
          continue
        }
        $leitor = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
        $corpoTexto = $leitor.ReadToEnd()
        $leitor.Close()
        $dados = $corpoTexto | ConvertFrom-Json
        $codigoPedido = if ($dados.codigoPedido) { [string]$dados.codigoPedido } else { "?" }
        $itensEntrada = @($dados.itens)

        if ($itensEntrada.Count -eq 0) {
          Enviar-RespostaJson $res 400 @{ ok = $false; erro = "sem_itens" } $origem
          continue
        }

        $janela = Encontrar-JanelaDMaster $Config.filtroJanela
        if ($null -eq $janela) {
          Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Janela '$($Config.filtroJanela)' nao encontrada para pedido #$codigoPedido." -ForegroundColor Red
          Enviar-RespostaJson $res 404 @{
            ok = $false
            erro = "janela_nao_encontrada"
            filtroJanela = $Config.filtroJanela
          } $origem
          continue
        }

        $Ocupado = $true
        try {
          $hwnd = [IntPtr]::new([long]$janela.handle)
          if ([PonteWin32]::IsIconic($hwnd)) {
            [void][PonteWin32]::ShowWindow($hwnd, [PonteWin32]::SW_RESTORE)
          }
          [void][PonteWin32]::SetForegroundWindow($hwnd)
          Start-Sleep -Milliseconds $Config.atrasoFocoMs

          if ([PonteWin32]::GetForegroundWindow() -ne $hwnd) {
            Enviar-RespostaJson $res 409 @{
              ok = $false
              erro = "nao_focou_janela"
              tituloJanela = $janela.titulo
            } $origem
            continue
          }

          Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Lancando pedido #$codigoPedido em '$($janela.titulo)' ($($itensEntrada.Count) item(ns))..." -ForegroundColor Green

          $lancados = 0
          $unidadesLancadas = 0
          $interrompido = $null

          foreach ($item in $itensEntrada) {
            $ean = ([string]$item.ean) -replace "\D", ""
            $qtd = [int]$item.quantidade
            if ([string]::IsNullOrWhiteSpace($ean) -or $qtd -lt 1) { continue }

            if ($Config.modoQuantidade -eq "repetir" -or $qtd -eq 1) {
              for ($n = 1; $n -le $qtd; $n++) {
                if (Esc-Pressionado) { $interrompido = "cancelado_esc"; break }
                if ([PonteWin32]::GetForegroundWindow() -ne $hwnd) { $interrompido = "foco_perdido"; break }
                [System.Windows.Forms.SendKeys]::SendWait("$ean{ENTER}")
                $unidadesLancadas++
                Start-Sleep -Milliseconds $Config.atrasoEntreItensMs
              }
            } elseif ($Config.modoQuantidade -eq "multiplicador_x") {
              if (Esc-Pressionado) { $interrompido = "cancelado_esc"; break }
              if ([PonteWin32]::GetForegroundWindow() -ne $hwnd) { $interrompido = "foco_perdido"; break }
              [System.Windows.Forms.SendKeys]::SendWait("${qtd}x${ean}{ENTER}")
              $unidadesLancadas += $qtd
              Start-Sleep -Milliseconds $Config.atrasoEntreItensMs
            } else {
              if (Esc-Pressionado) { $interrompido = "cancelado_esc"; break }
              if ([PonteWin32]::GetForegroundWindow() -ne $hwnd) { $interrompido = "foco_perdido"; break }
              [System.Windows.Forms.SendKeys]::SendWait("${qtd}*${ean}{ENTER}")
              $unidadesLancadas += $qtd
              Start-Sleep -Milliseconds $Config.atrasoEntreItensMs
            }

            if ($interrompido) { break }
            $lancados++
          }

          if ($interrompido) {
            Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Pedido #$codigoPedido interrompido ($interrompido) apos $lancados item(ns)." -ForegroundColor Yellow
            Enviar-RespostaJson $res 200 @{
              ok = $false
              erro = $interrompido
              codigoPedido = $codigoPedido
              lancados = $lancados
              unidadesLancadas = $unidadesLancadas
            } $origem
          } else {
            Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Pedido #$codigoPedido concluido: $lancados item(ns), $unidadesLancadas un." -ForegroundColor Green
            Enviar-RespostaJson $res 200 @{
              ok = $true
              codigoPedido = $codigoPedido
              lancados = $lancados
              unidadesLancadas = $unidadesLancadas
              tituloJanela = $janela.titulo
            } $origem
          }
        } finally {
          $Ocupado = $false
        }
        continue
      }

      Enviar-RespostaJson $res 404 @{ ok = $false; erro = "rota_desconhecida" } $origem
    } catch {
      Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Erro: $($_.Exception.Message)" -ForegroundColor Red
      try {
        Enviar-RespostaJson $res 500 @{ ok = $false; erro = "erro_interno"; detalhe = $_.Exception.Message } $origem
      } catch { }
    }
  }
} finally {
  $Listener.Stop()
  $Listener.Close()
}
