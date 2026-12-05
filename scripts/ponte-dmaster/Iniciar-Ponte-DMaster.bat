@echo off
title Ponte DMaster PDV - Uniao Farma Sabara
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -NoExit -File "%~dp0ponte-dmaster.ps1"
