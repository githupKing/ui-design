#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
if [[ "${1:-run}" == run ]]; then
  if [[ ! -f .env ]]; then node scripts/init-env.mjs; fi
  set -a
  source .env
  set +a
  cd server
  exec go run . -f etc/design-api.yaml
fi
mkdir -p .tools/bin
cd server
go test ./...
go build -o ../.tools/bin/design-api .
