"""Spike 1 runner. Sends each label-free report to the deployed app's spike-suggest web
trigger (Forge LLM, isolated call, no tools) and saves the raw answers. It never reads
ground_truth.json; scoring is a separate step (score.py)."""
import json, sys, time, urllib.request, concurrent.futures as cf
model, secret_file, url_file = sys.argv[1], sys.argv[2], sys.argv[3]
limit = int(sys.argv[4]) if len(sys.argv) > 4 else None
secret = open(secret_file).read().strip()
url = [l.split()[1] for l in open(url_file) if l.startswith("spike-suggest")][0]
inputs = json.load(open("model_inputs.json", encoding="utf-8"))[:limit]
def call(item):
    body = json.dumps(dict(model=model, title=item["title"], body=item["body"])).encode()
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, data=body, headers={"x-clock-secret": secret, "Content-Type": "application/json"})
            out = json.load(urllib.request.urlopen(req, timeout=90))
            return dict(id=item["id"], **out)
        except Exception as e:
            err = str(e); time.sleep(3 * (attempt + 1))
    return dict(id=item["id"], error=err, suggestions=[])
with cf.ThreadPoolExecutor(4) as ex:
    res = list(ex.map(call, inputs))
json.dump(res, open(f"model_outputs_{model}.json", "w", encoding="utf-8"), indent=1)
print(model, "done", len(res), "errors", sum(1 for r in res if r.get("error")))
