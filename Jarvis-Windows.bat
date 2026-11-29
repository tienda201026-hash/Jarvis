@echo off
setlocal enabledelayedexpansion
chcp 65001 >nul
title J.A.R.V.I.S.
cd /d "%~dp0"
color 0C
set "MODELO=qwen2.5:3b"
echo.
echo    ==============================
echo           J . A . R . V . I . S
echo    ==============================
echo.

REM 1) Buscar Node.js y Ollama donde se instalan normalmente
for %%D in ("%ProgramFiles%\nodejs" "%ProgramFiles(x86)%\nodejs" "%LocalAppData%\Programs\nodejs" "%AppData%\npm") do if exist "%%~D\node.exe" set "PATH=%%~D;!PATH!"
for %%D in ("%LocalAppData%\Programs\Ollama" "%ProgramFiles%\Ollama") do if exist "%%~D\ollama.exe" set "PATH=%%~D;!PATH!"
set "FALTA="
where node >nul 2>nul || (
  echo  [X] Falta Node.js. Se abrira la pagina: descargue el boton verde LTS e instalelo.
  start "" https://nodejs.org
  set "FALTA=1"
)
where ollama >nul 2>nul || (
  echo  [X] Falta Ollama. Se abrira la pagina: descargue "Download for Windows" e instalelo.
  start "" https://ollama.com/download
  set "FALTA=1"
)
if defined FALTA (
  echo.
  echo  Cuando lo instale, reinicie la PC y abra Jarvis otra vez.
  pause
  exit /b
)
echo  [OK] Node.js y Ollama encontrados.
set "OLL=ollama"

REM 2) Componentes de Jarvis (solo la primera vez)
if not exist node_modules (
  echo  Preparando Jarvis, espere un momento...
  call npm install --silent --no-fund --no-audit
)

REM 2b) Buscar y aplicar actualizaciones de Jarvis
node actualizar.mjs

REM 3) Encender el cerebro gratis
curl -s http://127.0.0.1:11434 >nul 2>nul
if errorlevel 1 (
  start "" /min "%OLL%" serve
  timeout /t 4 >nul
)

REM 4) Descargar el cerebro (solo la primera vez, unos 2 GB)
"%OLL%" list | findstr /i /c:"%MODELO%" >nul
if errorlevel 1 (
  echo  Descargando el cerebro de Jarvis por primera vez ^(unos 2 GB^). Esto tarda unos minutos...
  "%OLL%" pull %MODELO%
)

REM 5) Icono en el escritorio (solo la primera vez)
if not exist ".acceso-creado" (
  powershell -NoProfile -Command "$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\Jarvis.lnk');$s.TargetPath='%~dp0Jarvis-Windows.bat';$s.WorkingDirectory='%~dp0';$s.Description='J.A.R.V.I.S.';$s.Save()" && echo ok> ".acceso-creado"
  echo  Le deje un icono "Jarvis" en el escritorio.
)

REM 6) Abrir la ventana de Jarvis (Edge primero: tiene las voces profesionales "Natural" gratis)
set "URL=http://localhost:3000"
set "NAV="
for %%P in ("%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe") do if not defined NAV if exist %%P set "NAV=%%~P"
if defined NAV (
  start "" /b cmd /c "timeout /t 2 >nul & start "" "!NAV!" --app=%URL% --autoplay-policy=no-user-gesture-required"
) else (
  start "" /b cmd /c "timeout /t 2 >nul & start "" %URL%"
)

REM 7) Encender Jarvis
node server.js
pause
