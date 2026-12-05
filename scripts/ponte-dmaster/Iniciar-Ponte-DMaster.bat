@echo off
title Ponte DMaster PDV - Uniao Farma Sabara
cd /d "%~dp0"
net session >nul 2>&1
if %errorlevel% neq 0 (
  powershell -NoProfile -Command "Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile -ExecutionPolicy Bypass -NoExit -File \"%~dp0ponte-dmaster.ps1\"' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -NoExit -File "%~dp0ponte-dmaster.ps1"
