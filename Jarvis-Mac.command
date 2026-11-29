#!/bin/bash
cd "$(dirname "$0")"
MODELO="qwen2.5:3b"
printf '\n\033[31m   J . A . R . V . I . S\033[0m\n\n'

if ! command -v node >/dev/null 2>&1; then
  echo " Falta Node.js. Se abrirá la página: instale la versión LTS y abra Jarvis otra vez."
  open https://nodejs.org; read -p " Enter para salir..."; exit
fi
if ! command -v ollama >/dev/null 2>&1 && [ ! -d /Applications/Ollama.app ]; then
  echo " Falta Ollama (el cerebro gratis). Se abrirá la página: instálelo y abra Jarvis otra vez."
  open https://ollama.com/download; read -p " Enter para salir..."; exit
fi
[ -d node_modules ] || { echo " Preparando Jarvis..."; npm install --silent --no-fund --no-audit; }
node actualizar.mjs
if ! curl -s http://127.0.0.1:11434 >/dev/null; then
  open -a Ollama 2>/dev/null || (ollama serve >/dev/null 2>&1 &)
  sleep 4
fi
OLL=$(command -v ollama || echo /Applications/Ollama.app/Contents/Resources/ollama)
if ! "$OLL" list | grep -qi "$MODELO"; then
  echo " Descargando el cerebro de Jarvis por primera vez (unos 2 GB)..."
  "$OLL" pull "$MODELO"
fi
( sleep 2; open -na "Google Chrome" --args --app=http://localhost:3000 --autoplay-policy=no-user-gesture-required 2>/dev/null || open http://localhost:3000 ) &
node server.js
