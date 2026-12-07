@echo off
title TechOS - Assistencia Tecnica (Local PC)
cd /d "%~dp0"
echo ========================================================
echo   TechOS - Sistema de Assistencia Tecnica & Estoque
echo   Rodando 100%% offline/local neste computador (Porta 3001)
echo ========================================================
echo.
if not exist "node_modules" (
  echo Instalando dependencias na primeira execucao...
  call npm install
)
node node_modules\vite\bin\vite.js --port 3001 --host --open
pause
