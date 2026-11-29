"""Bounded, local-only batch adapter. Model downloaded separately; never pulls at runtime."""
import json
import sys
import fasttext

model = fasttext.load_model(sys.argv[1])
texts = json.load(sys.stdin)
if not isinstance(texts, list) or len(texts) > 1601:
    raise ValueError("Expected at most 1601 text samples")
results = []
for text in texts:
    labels, scores = model.predict(str(text)[:20000].replace("\n", " "), k=3)
    results.append([[str(label).removeprefix("__label__"), float(score)] for label, score in zip(labels, scores)])
json.dump(results, sys.stdout)
