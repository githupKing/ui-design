#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
GOCTL_VERSION=v1.10.2
mkdir -p .tools/bin .tools/goctl
mkdir -p server/internal/domain/schema
cp contracts/document.schema.json server/internal/domain/schema/document.schema.json
if [[ ! -x .tools/bin/goctl ]] || ! .tools/bin/goctl --version | head -1 | grep -q "1.10.2"; then
  GOBIN="$PWD/.tools/bin" go install "github.com/zeromicro/go-zero/tools/goctl@$GOCTL_VERSION"
fi
.tools/bin/goctl api validate --api contracts/design.api
.tools/bin/goctl template init --home "$PWD/.tools/goctl"
cp examples/goctl/handler.tpl .tools/goctl/api/handler.tpl
cp examples/goctl/logic.tpl .tools/goctl/api/logic.tpl
.tools/bin/goctl api go --api contracts/design.api --dir server --style go_zero --home "$PWD/.tools/goctl"
node scripts/generate-api.mjs
