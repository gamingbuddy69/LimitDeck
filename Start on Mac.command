#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.opencode/bin:$HOME/.bun/bin:$PATH"
if ! command -v node >/dev/null; then
  echo 'Install Node.js 22.13 or newer from nodejs.org, then try again.'
  exit 1
fi
if [ ! -f generated/qr.cjs ]; then npm ci && npm run build:phone || exit 1; fi
(sleep 1; open 'http://127.0.0.1:4731') &
exec node --env-file-if-exists=.env server.mjs
