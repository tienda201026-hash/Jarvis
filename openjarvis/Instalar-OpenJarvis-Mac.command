#!/bin/bash
# Instala OpenJarvis (Stanford) UNA sola vez. Después, todo se actualiza solo desde GitHub al abrir Jarvis.
cd "$(dirname "$0")/.."
printf '\n\033[36m   Instalando OpenJarvis (motor local de Stanford)\033[0m\n\n'
curl -fsSL https://open-jarvis.github.io/OpenJarvis/install.sh | bash || { echo " No se pudo instalar OpenJarvis."; read -p " Enter para salir..."; exit 1; }

# Voz neuronal local (Kokoro) y oído (Whisper)
command -v brew >/dev/null 2>&1 && brew install espeak-ng >/dev/null 2>&1
OJ="$HOME/.openjarvis"
if command -v uv >/dev/null 2>&1 && [ -x "$OJ/.venv/bin/python" ]; then
  uv pip install --python "$OJ/.venv/bin/python" -e "$OJ/src[voice,speech]" || echo " (La voz neuronal no se pudo instalar; OpenJarvis funciona igual en texto.)"
fi

node openjarvis/sincronizar.mjs
echo
echo " [OK] Listo. Pruebe:   jarvis chat --voice"
read -p " Enter para salir..."
