#Requires -Version 5.1
<#
  Ponte DMaster PDV — União Farma Sabará (v1.5)
  Servidor local (127.0.0.1:47821) que:
  1) Recebe os itens do painel /interno/separacao e digita no DMaster PDV simulando leitor USB real (com trava anti-esbarrao BlockInput).
  2) Imprime etiquetas e romaneios 80mm silenciosamente em ESC/POS RAW nativo (< 0,3s) ou HTML silencioso sem janela do Chrome.
#>

[CmdletBinding()]
param(
  [int]$Porta = 47821
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

Add-Type @"
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;

public class JanelaInfo {
  public int Pid;
  public string Processo;
  public string Titulo;
  public long Handle;
}

public static class PonteWin32 {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

  [DllImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool IsWindowVisible(IntPtr hWnd);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

  [DllImport("user32.dll", CharSet = CharSet.Unicode)]
  public static extern int GetWindowTextLength(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern IntPtr GetForegroundWindow();

  [DllImport("user32.dll")]
  public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

  [DllImport("kernel32.dll")]
  public static extern uint GetCurrentThreadId();

  [DllImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool AttachThreadInput(uint idAttach, uint idAttachTo, bool fAttach);

  [DllImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool SetForegroundWindow(IntPtr hWnd);

  [DllImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool BringWindowToTop(IntPtr hWnd);

  [DllImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  [DllImport("user32.dll")]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool IsIconic(IntPtr hWnd);

  [DllImport("user32.dll")]
  public static extern short GetAsyncKeyState(int vKey);

  [DllImport("user32.dll")]
  public static extern uint MapVirtualKey(uint uCode, uint uMapType);

  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);

  [DllImport("user32.dll", SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool BlockInput([MarshalAs(UnmanagedType.Bool)] bool fBlockIt);

  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  [return: MarshalAs(UnmanagedType.Bool)]
  public static extern bool SetDefaultPrinter(string pszPrinter);

  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Ansi)]
  public class DOCINFOA {
    [MarshalAs(UnmanagedType.LPStr)] public string pDocName;
    [MarshalAs(UnmanagedType.LPStr)] public string pOutputFile;
    [MarshalAs(UnmanagedType.LPStr)] public string pDataType;
  }

  [DllImport("winspool.drv", EntryPoint = "OpenPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool OpenPrinter([MarshalAs(UnmanagedType.LPStr)] string szPrinter, out IntPtr hPrinter, IntPtr pd);

  [DllImport("winspool.drv", EntryPoint = "ClosePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool ClosePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", EntryPoint = "StartDocPrinterA", SetLastError = true, CharSet = CharSet.Ansi, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool StartDocPrinter(IntPtr hPrinter, int level, [In, MarshalAs(UnmanagedType.LPStruct)] DOCINFOA di);

  [DllImport("winspool.drv", EntryPoint = "EndDocPrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool EndDocPrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", EntryPoint = "StartPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool StartPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", EntryPoint = "EndPagePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool EndPagePrinter(IntPtr hPrinter);

  [DllImport("winspool.drv", EntryPoint = "WritePrinter", SetLastError = true, ExactSpelling = true, CallingConvention = CallingConvention.StdCall)]
  public static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);

  public static bool EnviarBytesRawImpressora(string nomeImpressora, byte[] dados) {
    IntPtr hPrinter = IntPtr.Zero;
    IntPtr pUnmanagedBytes = IntPtr.Zero;
    var di = new DOCINFOA { pDocName = "Uniao Farma 80mm", pDataType = "RAW" };
    bool sucesso = false;
    try {
      if (!OpenPrinter(nomeImpressora.Normalize(), out hPrinter, IntPtr.Zero)) return false;
      if (StartDocPrinter(hPrinter, 1, di)) {
        if (StartPagePrinter(hPrinter)) {
          pUnmanagedBytes = Marshal.AllocCoTaskMem(dados.Length);
          Marshal.Copy(dados, 0, pUnmanagedBytes, dados.Length);
          int escritos = 0;
          sucesso = WritePrinter(hPrinter, pUnmanagedBytes, dados.Length, out escritos);
          EndPagePrinter(hPrinter);
        }
        EndDocPrinter(hPrinter);
      }
      return sucesso;
    } finally {
      if (pUnmanagedBytes != IntPtr.Zero) Marshal.FreeCoTaskMem(pUnmanagedBytes);
      if (hPrinter != IntPtr.Zero) ClosePrinter(hPrinter);
    }
  }

  public const int SW_SHOW = 5;
  public const int SW_RESTORE = 9;
  public const int VK_ESCAPE = 0x1B;
  public const byte VK_MENU = 0x12;
  public const byte VK_RETURN = 0x0D;
  public const byte VK_MULTIPLY = 0x6A;
  public const byte VK_X = 0x58;
  public const uint KEYEVENTF_KEYUP = 0x0002;
  public const uint KEYEVENTF_EXTENDEDKEY = 0x0001;

  public static List<JanelaInfo> ListarTodasJanelasVisiveis() {
    var resultado = new List<JanelaInfo>();
    var processos = new Dictionary<int, string>();
    foreach (var p in Process.GetProcesses()) {
      try { processos[p.Id] = p.ProcessName; } catch { }
    }
    EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
      if (!IsWindowVisible(hWnd)) return true;
      int len = GetWindowTextLength(hWnd);
      if (len <= 0) return true;
      var sb = new StringBuilder(len + 1);
      GetWindowText(hWnd, sb, sb.Capacity);
      string titulo = sb.ToString().Trim();
      if (string.IsNullOrEmpty(titulo)) return true;
      uint pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      string nomeProc = processos.ContainsKey((int)pid) ? processos[(int)pid] : "";
      resultado.Add(new JanelaInfo {
        Pid = (int)pid,
        Processo = nomeProc,
        Titulo = titulo,
        Handle = hWnd.ToInt64()
      });
      return true;
    }, IntPtr.Zero);
    return resultado;
  }

  public static uint PidEmFoco() {
    IntPtr fg = GetForegroundWindow();
    if (fg == IntPtr.Zero) return 0;
    uint pid = 0;
    GetWindowThreadProcessId(fg, out pid);
    return pid;
  }

  public static bool ForcarFocoJanela(IntPtr alvoHwnd) {
    if (IsIconic(alvoHwnd)) {
      ShowWindow(alvoHwnd, SW_RESTORE);
    } else {
      ShowWindow(alvoHwnd, SW_SHOW);
    }

    IntPtr fgHwnd = GetForegroundWindow();
    uint fgPid = 0;
    uint alvoPid = 0;
    uint fgThread = fgHwnd != IntPtr.Zero ? GetWindowThreadProcessId(fgHwnd, out fgPid) : 0;
    uint alvoThread = GetWindowThreadProcessId(alvoHwnd, out alvoPid);
    uint minhaThread = GetCurrentThreadId();

    bool anexouFg = false;
    bool anexouAlvo = false;
    try {
      keybd_event(VK_MENU, 0, KEYEVENTF_EXTENDEDKEY, UIntPtr.Zero);
      keybd_event(VK_MENU, 0, KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP, UIntPtr.Zero);

      if (fgThread != 0 && fgThread != minhaThread) {
        anexouFg = AttachThreadInput(minhaThread, fgThread, true);
      }
      if (alvoThread != 0 && alvoThread != minhaThread && alvoThread != fgThread) {
        anexouAlvo = AttachThreadInput(minhaThread, alvoThread, true);
      }

      BringWindowToTop(alvoHwnd);
      SetForegroundWindow(alvoHwnd);
    } finally {
      if (anexouAlvo) AttachThreadInput(minhaThread, alvoThread, false);
      if (anexouFg) AttachThreadInput(minhaThread, fgThread, false);
    }

    System.Threading.Thread.Sleep(250);
    return PidEmFoco() == alvoPid;
  }

  public static void EnviarTecla(byte vk, int pausaMs) {
    byte scan = (byte)MapVirtualKey(vk, 0);
    keybd_event(vk, scan, 0, UIntPtr.Zero);
    if (pausaMs > 0) System.Threading.Thread.Sleep(pausaMs);
    keybd_event(vk, scan, KEYEVENTF_KEYUP, UIntPtr.Zero);
  }
}
"@

$PastaBase = Split-Path -Parent $MyInvocation.MyCommand.Path
$ArquivoConfig = Join-Path $PastaBase "config.json"

function Eh-Administrador {
  $id = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($id)
  return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
}

function Novo-TokenLocal {
  $bytes = New-Object byte[] 12
  [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  return ([System.BitConverter]::ToString($bytes) -replace "-", "").ToLowerInvariant()
}

function Carregar-Config {
  $padrao = [ordered]@{
    token = Novo-TokenLocal
    filtroJanela = "DMASTER"
    modoQuantidade = "repetir"
    impressora = ""
    modoImpressao = "escpos"
    bloquearEntrada = $true
    atrasoEntreItensMs = 320
    atrasoEntreTeclasMs = 15
    atrasoFocoMs = 300
  }
  if (Test-Path -LiteralPath $ArquivoConfig) {
    try {
      $lido = Get-Content -LiteralPath $ArquivoConfig -Raw -Encoding UTF8 | ConvertFrom-Json
      if ($lido.token) { $padrao.token = [string]$lido.token }
      if ($null -ne $lido.filtroJanela -and ([string]$lido.filtroJanela).Trim()) { $padrao.filtroJanela = ([string]$lido.filtroJanela).Trim() }
      if ($lido.modoQuantidade -in @("repetir", "multiplicador_x", "multiplicador_asterisco")) { $padrao.modoQuantidade = [string]$lido.modoQuantidade }
      if ($null -ne $lido.impressora) { $padrao.impressora = ([string]$lido.impressora).Trim() }
      if ($lido.modoImpressao -in @("escpos", "html")) { $padrao.modoImpressao = [string]$lido.modoImpressao }
      if ($null -ne $lido.bloquearEntrada) { $padrao.bloquearEntrada = [bool]$lido.bloquearEntrada }
      if ($lido.atrasoEntreItensMs -as [int]) { $padrao.atrasoEntreItensMs = [Math]::Max(120, [Math]::Min(2000, [int]$lido.atrasoEntreItensMs)) }
      if ($lido.atrasoEntreTeclasMs -as [int]) { $padrao.atrasoEntreTeclasMs = [Math]::Max(5, [Math]::Min(100, [int]$lido.atrasoEntreTeclasMs)) }
      if ($lido.atrasoFocoMs -as [int]) { $padrao.atrasoFocoMs = [Math]::Max(150, [Math]::Min(2000, [int]$lido.atrasoFocoMs)) }
    } catch {
      Write-Warning "Nao foi possivel ler config.json; recriando configuracao padrao."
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
  $ignorados = @("Program Manager", "Microsoft Text Input Application", "Windows Input Experience")
  $lista = @()
  foreach ($j in [PonteWin32]::ListarTodasJanelasVisiveis()) {
    if ($j.Titulo -in $ignorados) { continue }
    $lista += [ordered]@{
      pid = $j.Pid
      processo = $j.Processo
      titulo = $j.Titulo
      handle = $j.Handle
    }
  }
  return $lista
}

function Listar-Impressoras {
  $padrao = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName
  $lista = @()
  foreach ($nome in [System.Drawing.Printing.PrinterSettings]::InstalledPrinters) {
    $lista += [string]$nome
  }
  return @{ padrao = $padrao; impressoras = $lista }
}

function Imprimir-HtmlSilencioso([string]$html, [string]$nomeImpressora) {
  $padraoAnterior = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName
  $trocou = $false
  $tempHtml = Join-Path $env:TEMP ("uf-etiqueta-" + [Guid]::NewGuid().ToString("N") + ".html")
  try {
    [System.IO.File]::WriteAllText($tempHtml, $html, [System.Text.Encoding]::UTF8)
    if (-not [string]::IsNullOrWhiteSpace($nomeImpressora) -and $nomeImpressora -ne $padraoAnterior) {
      if ([PonteWin32]::SetDefaultPrinter($nomeImpressora)) {
        $trocou = $true
        Start-Sleep -Milliseconds 150
      }
    }

    $erroThread = $null
    $thread = New-Object System.Threading.Thread([System.Threading.ThreadStart]{
      try {
        $wb = New-Object System.Windows.Forms.WebBrowser
        $wb.ScriptErrorsSuppressed = $true
        $wb.AllowNavigation = $true
        $wb.Navigate("file:///" + ($tempHtml -replace "\\", "/"))
        $limite = [DateTime]::UtcNow.AddSeconds(8)
        while ($wb.ReadyState -ne [System.Windows.Forms.WebBrowserReadyState]::Complete -and [DateTime]::UtcNow -lt $limite) {
          [System.Windows.Forms.Application]::DoEvents()
          Start-Sleep -Milliseconds 40
        }
        $wb.Print()
        $esperaPrint = [DateTime]::UtcNow.AddSeconds(2)
        while ([DateTime]::UtcNow -lt $esperaPrint) {
          [System.Windows.Forms.Application]::DoEvents()
          Start-Sleep -Milliseconds 40
        }
        $wb.Dispose()
      } catch {
        $erroThread = $_.Exception.Message
      }
    })
    $thread.SetApartmentState([System.Threading.ApartmentState]::STA)
    $thread.Start()
    $thread.Join(12000) | Out-Null
    if ($erroThread) { throw $erroThread }
    return $true
  } finally {
    if ($trocou -and -not [string]::IsNullOrWhiteSpace($padraoAnterior)) {
      Start-Sleep -Milliseconds 300
      [void][PonteWin32]::SetDefaultPrinter($padraoAnterior)
    }
    if (Test-Path -LiteralPath $tempHtml) {
      Remove-Item -LiteralPath $tempHtml -Force -ErrorAction SilentlyContinue
    }
  }
}

function Encontrar-JanelaDMaster([string]$filtro) {
  if ([string]::IsNullOrWhiteSpace($filtro)) { return $null }
  $termo = $filtro.Trim().ToLowerInvariant()
  $janelas = Listar-JanelasAbertas
  foreach ($j in $janelas) {
    if ($j.titulo.Trim().ToLowerInvariant() -eq $termo) {
      return $j
    }
  }
  foreach ($j in $janelas) {
    if ($j.titulo.ToLowerInvariant().Contains($termo) -or $j.processo.ToLowerInvariant().Contains($termo)) {
      return $j
    }
  }
  return $null
}

function Nome-ProcessoPorPid([uint32]$pidNum) {
  try { return (Get-Process -Id $pidNum -ErrorAction Stop).ProcessName } catch { return "desconhecido" }
}

function Esc-Pressionado {
  return (([PonteWin32]::GetAsyncKeyState([PonteWin32]::VK_ESCAPE) -band 0x8000) -ne 0)
}

function Digitar-SequenciaHardware([string]$texto, [int]$atrasoTeclaMs) {
  foreach ($ch in $texto.ToCharArray()) {
    if ($ch -ge '0' -and $ch -le '9') {
      [PonteWin32]::EnviarTecla([byte][int]$ch, 6)
    } elseif ($ch -eq 'x' -or $ch -eq 'X') {
      [PonteWin32]::EnviarTecla([PonteWin32]::VK_X, 6)
    } elseif ($ch -eq '*') {
      [PonteWin32]::EnviarTecla([PonteWin32]::VK_MULTIPLY, 6)
    }
    Start-Sleep -Milliseconds $atrasoTeclaMs
  }
  [PonteWin32]::EnviarTecla([PonteWin32]::VK_RETURN, 10)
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
$Admin = Eh-Administrador
$Prefixo = "http://127.0.0.1:$Porta/"

$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add($Prefixo)
$Listener.Start()

Clear-Host
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  PONTE DMASTER PDV - UNIAO FARMA SABARA (v1.5 ATIVA)" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "  Endereco local : $Prefixo" -ForegroundColor Green
Write-Host "  Chave da ponte : $($Config.token)" -ForegroundColor Yellow
Write-Host "  Janela alvo    : $($Config.filtroJanela)" -ForegroundColor White
Write-Host "  Modo qtd       : $($Config.modoQuantidade)" -ForegroundColor White
Write-Host "  Impressora     : $(if ($Config.impressora) { $Config.impressora } else { 'Padrao do Windows' }) ($($Config.modoImpressao))" -ForegroundColor White
Write-Host "  Trava teclado  : $(if ($Config.bloquearEntrada) { 'LIGADA (BlockInput)' } else { 'DESLIGADA' })" -ForegroundColor White
Write-Host "  Administrador  : $(if ($Admin) { 'SIM' } else { 'NAO' })" -ForegroundColor $(if ($Admin) { "Green" } else { "Yellow" })
Write-Host ""
Write-Host "  Mantenha esta janela minimizada enquanto usar o balcao." -ForegroundColor Gray
Write-Host "  Aperte ESC durante um lancamento para interromper na hora." -ForegroundColor Gray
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

      if ($metodo -eq "GET" -and $caminho -eq "/status") {
        $janela = Encontrar-JanelaDMaster $Config.filtroJanela
        $tokenInformado = $req.Headers["X-Ponte-Token"]
        $autenticado = ($tokenInformado -eq $Config.token)
        Enviar-RespostaJson $res 200 @{
          ok = $true
          versao = "1.5.0"
          administrador = $Admin
          autenticado = $autenticado
          ocupado = $Ocupado
          filtroJanela = $Config.filtroJanela
          modoQuantidade = $Config.modoQuantidade
          impressora = $Config.impressora
          modoImpressao = $Config.modoImpressao
          bloquearEntrada = [bool]$Config.bloquearEntrada
          suportaImpressaoSilenciosa = $true
          suportaEscPosRaw = $true
          atrasoEntreItensMs = $Config.atrasoEntreItensMs
          janelaEncontrada = ($null -ne $janela)
          tituloJanela = if ($janela) { $janela.titulo } else { $null }
          processoJanela = if ($janela) { $janela.processo } else { $null }
        } $origem
        continue
      }

      if ($req.Headers["X-Ponte-Token"] -ne $Config.token) {
        Enviar-RespostaJson $res 401 @{ ok = $false; erro = "chave_invalida" } $origem
        continue
      }

      if ($metodo -eq "GET" -and $caminho -eq "/janelas") {
        $janelas = Listar-JanelasAbertas
        Enviar-RespostaJson $res 200 @{ ok = $true; janelas = $janelas } $origem
        continue
      }

      if ($metodo -eq "GET" -and $caminho -eq "/impressoras") {
        $info = Listar-Impressoras
        Enviar-RespostaJson $res 200 @{
          ok = $true
          padrao = $info.padrao
          impressoras = $info.impressoras
          selecionada = $Config.impressora
        } $origem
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
        if ($null -ne $dados.impressora) {
          $Config.impressora = ([string]$dados.impressora).Trim().Substring(0, [Math]::Min(120, ([string]$dados.impressora).Trim().Length))
        }
        if ($dados.modoImpressao -in @("escpos", "html")) {
          $Config.modoImpressao = [string]$dados.modoImpressao
        }
        if ($null -ne $dados.bloquearEntrada) {
          $Config.bloquearEntrada = [bool]$dados.bloquearEntrada
        }
        if ($dados.atrasoEntreItensMs -as [int]) {
          $Config.atrasoEntreItensMs = [Math]::Max(120, [Math]::Min(2000, [int]$dados.atrasoEntreItensMs))
        }
        Salvar-Config $Config
        $janela = Encontrar-JanelaDMaster $Config.filtroJanela
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Config atualizada: janela='$($Config.filtroJanela)' modo='$($Config.modoQuantidade)' impressora='$($Config.impressora)' print='$($Config.modoImpressao)' trava=$($Config.bloquearEntrada)" -ForegroundColor DarkCyan
        Enviar-RespostaJson $res 200 @{
          ok = $true
          filtroJanela = $Config.filtroJanela
          modoQuantidade = $Config.modoQuantidade
          impressora = $Config.impressora
          modoImpressao = $Config.modoImpressao
          bloquearEntrada = [bool]$Config.bloquearEntrada
          atrasoEntreItensMs = $Config.atrasoEntreItensMs
          janelaEncontrada = ($null -ne $janela)
          tituloJanela = if ($janela) { $janela.titulo } else { $null }
        } $origem
        continue
      }

      if ($metodo -eq "POST" -and $caminho -eq "/imprimir-raw") {
        $leitor = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
        $corpoTexto = $leitor.ReadToEnd()
        $leitor.Close()
        $dados = $corpoTexto | ConvertFrom-Json
        $rawBase64 = if ($dados.rawBase64) { [string]$dados.rawBase64 } else { "" }
        if ([string]::IsNullOrWhiteSpace($rawBase64)) {
          Enviar-RespostaJson $res 400 @{ ok = $false; erro = "raw_vazio" } $origem
          continue
        }
        $bytesRaw = [System.Convert]::FromBase64String($rawBase64)
        $impAlvo = if ($dados.impressora -and ([string]$dados.impressora).Trim()) { ([string]$dados.impressora).Trim() } else { $Config.impressora }
        if ([string]::IsNullOrWhiteSpace($impAlvo)) {
          $impAlvo = (New-Object System.Drawing.Printing.PrinterSettings).PrinterName
        }
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Imprimindo ESC/POS RAW ($($bytesRaw.Length) bytes) em '$impAlvo'..." -ForegroundColor Cyan
        $enviado = [PonteWin32]::EnviarBytesRawImpressora($impAlvo, $bytesRaw)
        if (-not $enviado) {
          Enviar-RespostaJson $res 500 @{ ok = $false; erro = "falha_spooler_raw"; impressora = $impAlvo } $origem
          continue
        }
        Enviar-RespostaJson $res 200 @{ ok = $true; impressora = $impAlvo; bytes = $bytesRaw.Length; modo = "escpos" } $origem
        continue
      }

      if ($metodo -eq "POST" -and $caminho -eq "/imprimir") {
        $leitor = New-Object System.IO.StreamReader($req.InputStream, [System.Text.Encoding]::UTF8)
        $corpoTexto = $leitor.ReadToEnd()
        $leitor.Close()
        $dados = $corpoTexto | ConvertFrom-Json
        $html = if ($dados.html) { [string]$dados.html } else { "" }
        if ([string]::IsNullOrWhiteSpace($html)) {
          Enviar-RespostaJson $res 400 @{ ok = $false; erro = "html_vazio" } $origem
          continue
        }
        $imp = if ($dados.impressora -and ([string]$dados.impressora).Trim()) { ([string]$dados.impressora).Trim() } else { $Config.impressora }
        Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Imprimindo etiqueta 80mm silenciosamente ($(if ($imp) { $imp } else { 'Padrao' }))..." -ForegroundColor Cyan
        Imprimir-HtmlSilencioso $html $imp | Out-Null
        Enviar-RespostaJson $res 200 @{ ok = $true; impressora = if ($imp) { $imp } else { "padrao" } } $origem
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
        $entradaBloqueada = $false
        try {
          $hwnd = [IntPtr]::new([long]$janela.handle)
          $pidAlvo = [uint32]$janela.pid

          $focou = [PonteWin32]::ForcarFocoJanela($hwnd)
          if (-not $focou) {
            Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Aguardando foco em '$($janela.titulo)' (PID $pidAlvo)..." -ForegroundColor Yellow
            for ($t = 0; $t -lt 30; $t++) {
              if (Esc-Pressionado) { break }
              if ([PonteWin32]::PidEmFoco() -eq $pidAlvo) { $focou = $true; break }
              Start-Sleep -Milliseconds 150
            }
          }

          if (-not $focou) {
            $pidFoco = [PonteWin32]::PidEmFoco()
            $nomeFoco = Nome-ProcessoPorPid $pidFoco
            Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Nao conseguiu focar PID $pidAlvo ('$($janela.titulo)'). Foco atual: PID $pidFoco ($nomeFoco). Admin=$Admin" -ForegroundColor Yellow
            Enviar-RespostaJson $res 409 @{
              ok = $false
              erro = "nao_focou_janela"
              tituloJanela = $janela.titulo
            } $origem
            continue
          }

          Start-Sleep -Milliseconds $Config.atrasoFocoMs
          if ($Config.bloquearEntrada -and $Admin) {
            $entradaBloqueada = [PonteWin32]::BlockInput($true)
          }
          Write-Host "[$(Get-Date -Format 'HH:mm:ss')] Lancando pedido #$codigoPedido em '$($janela.titulo)' (handle=$($janela.handle), PID $pidAlvo, $($itensEntrada.Count) item(ns), trava=$entradaBloqueada)..." -ForegroundColor Green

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
                if ([PonteWin32]::PidEmFoco() -ne $pidAlvo) { $interrompido = "foco_perdido"; break }
                Digitar-SequenciaHardware $ean $Config.atrasoEntreTeclasMs
                $unidadesLancadas++
                Start-Sleep -Milliseconds $Config.atrasoEntreItensMs
              }
            } elseif ($Config.modoQuantidade -eq "multiplicador_x") {
              if (Esc-Pressionado) { $interrompido = "cancelado_esc"; break }
              if ([PonteWin32]::PidEmFoco() -ne $pidAlvo) { $interrompido = "foco_perdido"; break }
              Digitar-SequenciaHardware "${qtd}x${ean}" $Config.atrasoEntreTeclasMs
              $unidadesLancadas += $qtd
              Start-Sleep -Milliseconds $Config.atrasoEntreItensMs
            } else {
              if (Esc-Pressionado) { $interrompido = "cancelado_esc"; break }
              if ([PonteWin32]::PidEmFoco() -ne $pidAlvo) { $interrompido = "foco_perdido"; break }
              Digitar-SequenciaHardware "${qtd}*${ean}" $Config.atrasoEntreTeclasMs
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
          if ($entradaBloqueada) {
            [void][PonteWin32]::BlockInput($false)
          }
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
