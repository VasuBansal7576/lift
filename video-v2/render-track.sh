#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
track_name=${1:?Track name required}
output_path=${2:?Absolute output path required}
case "$track_name" in t1|t2|t3|t4) ;; *) exit 2 ;; esac
bash video-v2/run-heavy.sh python3 video-v2/check-tracks.py "$track_name"
bash video-v2/run-heavy.sh npx --yes hyperframes@0.9.106 render "video-v2/.hyperframes/track-checks/$track_name" --workers 1 --fps 30 --quality delivery --crf 18 -o "$output_path"
