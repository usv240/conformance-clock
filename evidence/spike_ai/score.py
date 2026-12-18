"""Score spike 1. Run only after run_model.py has finished.

Checks the ground-truth file is unchanged since it was frozen (sha256), then reports, per model:
  top-1: the first suggestion is the author's criterion
  top-3: the author's criterion is among the (at most three) suggestions
  level-1: the first suggestion has the same conformance level (A or AA) as the author's
  empty: the model said "not an accessibility failure" or returned nothing usable
Errors are split into model errors (a wrong or empty answer) and system errors (the call failed).
"""
import json, hashlib, sys, collections

expected = open("ground_truth.sha256").read().split()[0]
actual = hashlib.sha256(open("ground_truth.json", "rb").read()).hexdigest()
assert expected == actual, "ground_truth.json changed after it was frozen"
truth = {g["id"]: g for g in json.load(open("ground_truth.json"))}
W = json.load(open("wcag22.json"))

report = {"ground_truth_sha256": actual, "n": len(truth), "models": {}}
for model in sys.argv[1:]:
    out = {o["id"]: o for o in json.load(open(f"model_outputs_{model}.json", encoding="utf-8"))}
    c = collections.Counter()
    misses, confusions = [], collections.Counter()
    for i, g in truth.items():
        o = out.get(i, {"error": "missing", "suggestions": []})
        if o.get("error"):
            c["system_error"] += 1
            continue
        s = [x["sc"] for x in o.get("suggestions", [])]
        if not s:
            c["empty"] += 1
        if s[:1] == [g["truth"]]:
            c["top1"] += 1
        if g["truth"] in s[:3]:
            c["top3"] += 1
        if s and W[s[0]][0] == g["truth_level"]:
            c["level1"] += 1
        if g["truth"] not in s[:3]:
            misses.append(dict(id=i, url=g["url"], truth=g["truth"], suggested=s))
        if s and s[0] != g["truth"]:
            confusions[f'{g["truth"]} -> {s[0]}'] += 1
        c["tokens"] += (o.get("usage") or {}).get("total_tokens", 0)
    scored = len(truth) - c["system_error"]
    pct = lambda k: round(100 * c[k] / scored, 1) if scored else None
    report["models"][model] = dict(
        scored=scored, system_errors=c["system_error"], top1_pct=pct("top1"), top3_pct=pct("top3"),
        level1_pct=pct("level1"), empty=c["empty"], top1=c["top1"], top3=c["top3"],
        mean_tokens=round(c["tokens"] / max(1, scored)), top_confusions=confusions.most_common(10),
        misses_top3=misses)
    print(f"{model}: top-1 {c['top1']}/{scored} ({pct('top1')}%), top-3 {c['top3']}/{scored} ({pct('top3')}%), "
          f"level of first {pct('level1')}%, empty {c['empty']}, system errors {c['system_error']}")
json.dump(report, open("results.json", "w"), indent=1)
