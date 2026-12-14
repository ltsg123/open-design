#!/bin/bash
# Start a per-login Mac job. No global plugin or login item is installed.
set -euo pipefail
cd "$(dirname "$0")"
root="$PWD"
url=http://127.0.0.1:7458
label=local.designcanvas.lab
log="$root/data/canvas-lab/server.log"
ready() {
  curl -fsS --max-time 1 "$url/health" 2>/dev/null | grep -q '"app":"design-canvas-lab"'
}
if ! ready; then
  if [ -s "$HOME/.nvm/nvm.sh" ]; then
    set +u
    . "$HOME/.nvm/nvm.sh"
    set -u
  fi
  export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
  node_bin="$(command -v node || true)"
  if [ -z "$node_bin" ]; then
    echo '请安装 Node.js 20 或更高版本后重试。'
    exit 1
  fi
  mkdir -p "$(dirname "$log")"
  if [ ! -d node_modules ]; then npm ci; fi
  if [ ! -f dist-mcp-app/mcp-app.html ] || [ ! -f dist-mcp/design-canvas-mcp.mjs ]; then
    npm run build:mcp-app
    npm run build:mcp-server
  fi
  if ! launchctl list "$label" >/dev/null 2>&1; then
    launchctl submit -l "$label" -o "$log" -e "$log" -- /usr/bin/env "PATH=$PATH" "$node_bin" "$root/lab/server.mjs"
  fi
  for trial in {1..60}; do
    if ready; then break; fi
    sleep .25
  done
  if ! ready; then
    echo "测试台未启动，请检查 $log"
    tail -10 "$log" || true
    exit 1
  fi
fi
echo "Canvas Lab $url"
if [ "${CANVAS_LAB_NO_OPEN:-}" != 1 ]; then open "$url/"; fi
