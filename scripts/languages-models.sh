#!/usr/bin/env bash
# Run while holding an ops heavy-job slot. Installs only public local runtime/model files.
set -euo pipefail
root="${LIFT_LANGUAGE_HOME:-$HOME/.cache/lift/s15-models}"
mkdir -p "$root"
nice -n 15 uv venv --python 3.12 "$root/py312"
nice -n 15 uv pip install --python "$root/py312/bin/python" fasttext-turbo==0.1.1 sentence-transformers==3.4.1 'transformers==4.57.6'
nice -n 15 curl --fail --location 'https://huggingface.co/cis-lmu/glotlid/resolve/e9592e0a9bc3b6f2a946de94faaa188d1dd6f522/model_v4_small.bin' -o "$root/glotlid-v4-small.bin"
LIFT_LANGUAGE_HOME="$root" nice -n 15 "$root/py312/bin/python" - <<'PY'
import os
from huggingface_hub import snapshot_download
snapshot_download('sentence-transformers/LaBSE', revision='836121a0533e5664b21c7aacc5d22951f2b8b25b', local_dir=os.environ['LIFT_LANGUAGE_HOME']+'/labse', allow_patterns=['*.json','*.txt','*.safetensors'], max_workers=1)
PY
