@echo off
chcp 65001 >nul
title Instalar OpenJarvis
cd /d "%~dp0.."
echo.
echo    Instalando OpenJarvis (motor local de Stanford) - solo una vez
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://open-jarvis.github.io/OpenJarvis/install.ps1 | iex"
if errorlevel 1 (
  echo  No se pudo instalar OpenJarvis. Necesita Python 3.11-3.13 y Git instalados.
  pause
  exit /b
)
REM Voz neuronal local (Kokoro) y oido (Whisper)
pushd "%LOCALAPPDATA%\OpenJarvis\src" && (uv sync --extra desktop --extra voice --extra speech --group desktop-native || echo  La voz neuronal no se pudo instalar; OpenJarvis funciona igual en texto.) & popd
node openjarvis\sincronizar.mjs
echo.
echo  [OK] Listo. Pruebe en PowerShell:  cd "$env:LOCALAPPDATA\OpenJarvis\src"; uv run jarvis chat --voice
pause
