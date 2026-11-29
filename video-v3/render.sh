#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
output=${1:?absolute output path}; stage=${2:-review}
python3 video-v3/build.py
LIFT_ENCODE_STAGE="$stage" LIFT_ENCODER_LOG="${output}.encoder.jsonl" bash video-v3/run-heavy.sh npx --yes hyperframes@0.9.106 render video-v3 --workers 1 --fps 30 --quality delivery --crf 18 -o "$output" > "${output}.render.log" 2>&1
