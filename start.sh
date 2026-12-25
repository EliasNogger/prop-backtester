#!/bin/sh
# Starts the dashboard. The first time it installs what is needed, which takes a few minutes.
set -e
cd "$(dirname "$0")"
command -v node >/dev/null || { echo "Node.js 22 or newer is needed: https://nodejs.org"; exit 1; }
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/python -c "import fastapi,uvicorn,numba,jquantstats" 2>/dev/null || .venv/bin/python -m pip install -r requirements.txt
[ -f data/prices.parquet ] || .venv/bin/python tools/make_example.py --prices
[ -d dashboard/web/node_modules ] || (cd dashboard/web && npm ci)
[ -f dashboard/web/dist/index.html ] || (cd dashboard/web && npm run build)
export PORT="${PORT:-$(.venv/bin/python tools/open_page.py port)}"
.venv/bin/python tools/open_page.py &
echo "Open http://127.0.0.1:$PORT"
exec .venv/bin/python -X utf8 dashboard/server.py
