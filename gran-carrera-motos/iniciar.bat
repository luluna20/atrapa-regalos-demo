@echo off
title Gran Carrera Navidena de Motos
cd /d "%~dp0"
where node >nul 2>nul || (echo Instala Node.js desde https://nodejs.org y vuelve a abrir este archivo & pause & exit /b)
if not exist node_modules call npm install --omit=dev
set /p ADMIN_PASSWORD=Clave para el panel del jefe: 
start "" http://localhost:3000/tv
node server.js
pause
