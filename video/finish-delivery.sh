#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
ops_path=/Users/vasu/Desktop/lift-ops/launch
venv_python="$ops_path/tts-venv/bin/python"
# Build timing-bound sidecars, then check the actual final mixed diegetic audio.
python3 video/captions.py
bash video/run-heavy.sh ffmpeg -v error -y -i "$ops_path/lift-launch-A.mp4" -filter_complex '[0:a]atrim=start=0:end=2.5,asetpts=PTS-STARTPTS[a];[0:a]atrim=start=57:end=61.4,asetpts=PTS-STARTPTS[b];[a][b]concat=n=2:v=0:a=1[c]' -map '[c]' -ac 1 -ar 16000 "$ops_path/diegetic-mix-asr.wav"
bash video/run-heavy.sh npx --yes hyperframes@0.9.106 transcribe "$ops_path/diegetic-mix-asr.wav" --dir video --engine whisper --model small.en --json > "$ops_path/asr-final.json" 2> "$ops_path/asr-final.log"
for encode_name in A t1 t2 t3 t4; do
 stem=$encode_name
 if [[ "$encode_name" = A ]]; then stem=lift-launch-A; fi
 bash video/run-heavy.sh python3 video/package-review.py "$encode_name" > "$ops_path/$encode_name-package.json"
 bash video/run-heavy.sh "$venv_python" video/scan-encode.py "$ops_path/$stem.mp4" "$ops_path/scans/$encode_name" "$encode_name" > "$ops_path/$encode_name-ocr.log" 2>&1
 bash video/run-heavy.sh "$venv_python" video/scan-encode.py "recordings/launch/$stem-review.mp4" "$ops_path/scans/review-$encode_name" "$encode_name" > "$ops_path/review-$encode_name-ocr.log" 2>&1
done
python3 video/write-ledger.py
python3 video/verify-delivery.py
