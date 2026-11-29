#!/bin/bash
set -euo pipefail
slots=${LIFT_HEAVY_SLOTS:-$HOME/Desktop/lift-ops/heavy-slots}
# Respect an orchestrator-requested quiet window before taking any shared slot.
while python3 - "$(dirname "$0")/.heavy-pause-until" <<'PYWAIT'
from pathlib import Path
import sys,time
p=Path(sys.argv[1])
try:until=float(p.read_text())
except (FileNotFoundError,ValueError):until=0
sys.exit(0 if time.time()<until else 1)
PYWAIT
do
  echo 'S17 quiet window: waiting before new heavy work' >&2
  sleep 30
done
mkdir -p "$slots"
held_slot=""
release_slot() {
  if [[ -n "$held_slot" ]]; then
    rm -f "$held_slot/owner"
    rmdir "$held_slot" 2>/dev/null || true
  fi
}
trap release_slot EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
while [[ -z "$held_slot" ]]; do
  current_load=$(python3 -c 'import os; print(os.getloadavg()[0])')
  if python3 -c 'import sys;sys.exit(0 if float(sys.argv[1])>8 else 1)' "$current_load"; then
    echo "S17 waiting: one-minute load $current_load" >&2
    sleep 30
    continue
  fi
  for slot_number in 1 2 3; do
    candidate="$slots/slot$slot_number"
    if mkdir "$candidate" 2>/dev/null; then
      held_slot="$candidate"
      printf 'S17\npid=%s\nstarted=%s\n' "$$" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$held_slot/owner"
      break
    fi
  done
  if [[ -z "$held_slot" ]]; then echo 'S17 waiting for a global heavy-job slot' >&2; sleep 30; fi
done
uptime >&2
echo "S17 acquired ${held_slot##*/}" >&2
export PATH="$(cd "$(dirname "$0")" && pwd)/bin:$PATH"
export HYPERFRAMES_FFMPEG_PATH="$(cd "$(dirname "$0")" && pwd)/bin/ffmpeg"
nice -n 15 python3 "$(dirname "$0")/heavy-child.py" "$@"
