#!/usr/bin/env bash
# Local Song Battle Royale. macOS Control Center owns :5000 (AirPlay), so Vite uses 5173.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

FRONTEND_PORT="${FRONTEND_PORT:-5173}"
API_PORT="${API_PORT:-3001}"
API_LOG="${ROOT}/.local-api.log"
FRONT_LOG="${ROOT}/.local-frontend.log"

if [[ ! -x "${ROOT}/.venv/bin/python" ]]; then
  python3 -m venv "${ROOT}/.venv"
  "${ROOT}/.venv/bin/pip" install -r "${ROOT}/requirements.txt"
fi

if [[ ! -d "${ROOT}/node_modules" ]]; then
  npm ci
fi

if lsof -nP -iTCP:"${API_PORT}" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port ${API_PORT} is already in use. Stop that process or set API_PORT."
  exit 1
fi

if lsof -nP -iTCP:"${FRONTEND_PORT}" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "Port ${FRONTEND_PORT} is already in use. Stop that process or set FRONTEND_PORT."
  exit 1
fi

cleanup() {
  if [[ -n "${API_PID:-}" ]] && kill -0 "${API_PID}" >/dev/null 2>&1; then
    kill "${API_PID}" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT INT TERM

PORT="${API_PORT}" "${ROOT}/.venv/bin/python" "${ROOT}/server/app.py" >"${API_LOG}" 2>&1 &
API_PID=$!

for _ in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf "http://127.0.0.1:${API_PORT}/api/search?q=" >/dev/null; then
    break
  fi
  if ! kill -0 "${API_PID}" >/dev/null 2>&1; then
    echo "API failed to start. See ${API_LOG}"
    exit 1
  fi
  sleep 0.4
done

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || true)"
echo "Song Battle Royale"
echo "  this Mac:  http://127.0.0.1:${FRONTEND_PORT}"
if [[ -n "${LAN_IP}" ]]; then
  echo "  same Wi-Fi: http://${LAN_IP}:${FRONTEND_PORT}"
fi
echo "  API:       http://127.0.0.1:${API_PORT}"
echo "  stop:      Ctrl+C"

npx vite --port "${FRONTEND_PORT}" --host 0.0.0.0 --strictPort
