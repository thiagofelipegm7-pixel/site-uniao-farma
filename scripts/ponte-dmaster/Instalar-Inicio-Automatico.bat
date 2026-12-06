@echo off
title Instalar Inicio Automatico - Ponte DMaster
cd /d "%~dp0"
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
schtasks /Create /TN "UniaoFarma-PonteDMaster" /TR "powershell.exe -NoProfile -WindowStyle Minimized -ExecutionPolicy Bypass -File \"%~dp0ponte-dmaster.ps1\"" /SC ONLOGON /RL HIGHEST /F
if %errorlevel% equ 0 (
  echo.
  echo ============================================================
  echo   INICIO AUTOMATICO CONFIGURADO COM SUCESSO!
  echo   Toda vez que o PC da loja ligar, a Ponte DMaster vai abrir
  echo   minimizada e como Administrador automaticamente.
  echo ============================================================
) else (
  echo.
  echo Erro ao criar tarefa agendada. Tente executar como Administrador.
)
echo.
pause
