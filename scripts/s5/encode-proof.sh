#!/bin/sh
set -eu
proof=/Users/vasu/Desktop/lift-ops/proofs/s5
# Independent runs shown side by side. Freeze the shorter BEFORE at its real final frame; no cuts.
nice -n 15 ffmpeg -v error -y -threads 1 -i "$proof/agent-before.webm" -threads 1 -i "$proof/agent-after.webm" -filter_complex_threads 1 -filter_complex '[0:v]tpad=stop_mode=clone:stop_duration=300[left];[left][1:v]hstack=inputs=2:shortest=1[v]' -map '[v]' -c:v libvpx-vp9 -threads 1 -crf 38 -b:v 0 "$proof/agent-side-by-side.webm"
cp "$proof/agent-side-by-side.webm" recordings/s5/agent-side-by-side.webm
cp "$proof/guard.webm" recordings/s5/deploy-guard.webm
for file in passport-popup.png passport-books.png passport-python.png passport-w3c.png passport-github-csp.png passport-csp-popup.png passport-session.png guard-repaired.png guard-alert.png; do cp "$proof/$file" "recordings/s5/$file"; done
cp "$proof/agent-owner-report/score.png" recordings/s5/agent-owner-score.png
