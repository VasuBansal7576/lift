#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
cd "$ROOT"
exec npx tsx "$ROOT/scripts/skill-create-experiment.ts" "$@"
