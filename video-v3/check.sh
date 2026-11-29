#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 video-v3/build.py >&2
python3 video-v3/verify-source.py >&2
times=$(python3 - <<'PY'
import json
p=json.load(open('video-v3/timeline.json'));print(','.join(str(round(c['start']+c['duration']/2,3)) for c in p))
PY
)
bash video-v3/run-heavy.sh npx --yes hyperframes@0.9.106 check video-v3 --no-cache --json --at "$times"
