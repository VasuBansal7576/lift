#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
output=${1:?Provide the output path}
stage=${2:-review}
python3 video-v2/build.py
python3 - <<'PY' > /tmp/lift-s10-review-times.txt
import json
p=json.load(open('video-v2/timeline.json'));print(','.join(str(round(c['start']+d,3)) for c in p for d in [min(.8,c['duration']/3),c['duration']/2,c['duration']-.4]))
PY
bash video-v2/run-heavy.sh npx --yes hyperframes@0.9.106 check video-v2 --no-cache --json --at "$(cat /tmp/lift-s10-review-times.txt)" > "${output}.check.json" 2> "${output}.check.stderr"
python3 - "$output.check.json" <<'PY'
import sys,json
x=json.load(open(sys.argv[1]));assert x['ok'], 'HyperFrames gate failed; no render launched'
PY
LIFT_ENCODE_STAGE="$stage" LIFT_ENCODER_LOG="${output}.encoder.jsonl" bash video-v2/run-heavy.sh npx --yes hyperframes@0.9.106 render video-v2 --workers 1 --fps 30 --quality delivery --crf 18 -o "$output" > "${output}.render.log" 2>&1
