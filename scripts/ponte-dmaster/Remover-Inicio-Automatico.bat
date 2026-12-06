@echo off
title Remover Inicio Automatico - Ponte DMaster
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
schtasks /Delete /TN "UniaoFarma-PonteDMaster" /F
echo.
pause
