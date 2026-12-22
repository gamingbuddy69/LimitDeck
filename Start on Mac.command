#!/bin/bash
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.opencode/bin:$HOME/.bun/bin:$PATH"
if ! command -v node >/dev/null; then
  echo 'Install Node.js 22.13 or newer from nodejs.org, then try again.'
  exit 1
fi
if [ ! -f generated/qr.cjs ]; then npm ci || exit 1; fi
# Build at each start, so the phone gets the files of this version after an update.
if [ -d node_modules/esbuild ]; then npm run --silent build:phone; fi
if [ ! -f generated/qr.cjs ]; then exit 1; fi
(sleep 1; open 'http://127.0.0.1:4731') &
exec node --env-file-if-exists=.env server.mjs
