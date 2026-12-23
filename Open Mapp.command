#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")"
url=http://localhost:3000
if command -v xdg-open >/dev/null; then opener=xdg-open; else opener=open; fi
if curl -fsS "$url/@vite/client" >/dev/null 2>&1; then
  exec "$opener" "$url"
fi
if ! command -v node >/dev/null; then
  for binary in "$HOME"/.nvm/versions/node/*/bin/node "$HOME"/.local/share/*/bin/node /opt/homebrew/bin/node; do
    if [ -x "$binary" ]; then export PATH="$(dirname "$binary"):$PATH"; fi
  done
fi
if [ ! -f node_modules/vite/bin/vite.js ]; then npm install; fi
exec node node_modules/vite/bin/vite.js --host localhost --port 3000 --strictPort --open
