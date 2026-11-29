#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
ops=/Users/vasu/Desktop/lift-ops/launch
vpython="$ops/tts-venv/bin/python"
python3 video-v2/captions.py
bash video-v2/run-heavy.sh ffmpeg -v error -y -i "$ops/lift-launch-v2.mp4" -filter_complex '[0:a]atrim=start=0:end=2.5,asetpts=PTS-STARTPTS[a];[0:a]atrim=start=60:end=64.4,asetpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=0:a=1[c]' -map '[c]' -ac 1 -ar 16000 "$ops/v2-diegetic-asr.wav"
bash video-v2/run-heavy.sh npx --yes hyperframes@0.9.106 transcribe "$ops/v2-diegetic-asr.wav" --dir video-v2 --engine whisper --model small.en --json > "$ops/v2-asr.json" 2> "$ops/v2-asr.log"
for name in A t1 t2; do
 stem="$name-v2"; if [[ "$name" = A ]]; then stem=lift-launch-v2; fi
 bash video-v2/run-heavy.sh python3 video-v2/package-v2.py "$name" > "$ops/v2-$name-package.json"
 bash video-v2/run-heavy.sh "$vpython" video-v2/scan-encode.py "$ops/$stem.mp4" "$ops/v2-scans/$name" "$name" > "$ops/v2-$name-ocr.log" 2>&1
 bash video-v2/run-heavy.sh "$vpython" video-v2/scan-encode.py "recordings/launch/$stem-review.mp4" "$ops/v2-scans/review-$name" "$name" > "$ops/v2-review-$name-ocr.log" 2>&1
done
