"""Local, CPU bounded LaBSE; refuses network pulls at runtime."""
import os
os.environ['HF_HUB_OFFLINE'] = '1'
os.environ['TOKENIZERS_PARALLELISM'] = 'false'
import json
import sys
import torch
from sentence_transformers import SentenceTransformer

torch.set_num_threads(2)
torch.set_num_interop_threads(1)
pairs = json.load(sys.stdin)
if not isinstance(pairs, list) or len(pairs) > 20:
    raise ValueError('At most 20 pairs per batch')
model = SentenceTransformer(sys.argv[1], device='cpu', local_files_only=True)
flat = [text[:6000] for pair in pairs for text in pair]
emb = model.encode(flat, batch_size=2, normalize_embeddings=True, show_progress_bar=False)
json.dump([float(emb[i] @ emb[i+1]) for i in range(0, len(flat), 2)], sys.stdout)
