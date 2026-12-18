"""Build the spike-1 sample.

Ground truth = the WCAG success criterion the report's own author named (a human label,
written 2018-2022, before AI-written issues were common). The model input is the report
with every criterion number, criterion name, WCAG reference line, level field and link
removed, so the model has to infer the criterion from the described failure alone.
"""
import json, re, random, collections

W = json.load(open("wcag22.json"))
C = json.load(open("candidates.json", encoding="utf-8"))

# Repos that discuss WCAG itself, test tools or toy projects are not bug reports.
SKIP = re.compile(r"w3c/|act-rules|wai-|aria-practices|axe-core|a11y-guidelines|wcag|"
                  r"accessibility-insights|pa11y|alfa|demo|test|sandbox|practice|tutorial|"
                  r"homework|course", re.I)
SC_NUM = re.compile(r"(?<![\d.])[1-4]\.[1-5]\.\d{1,2}(?!\d)")
META = re.compile(r"success criteri|wcag\s*(reference|criteri|level|guideline|category|sc\b|principle)"
                  r"|^\W*(level|guideline|criteri\w*|principle)\W*:", re.I)


def strip(t):
    t = re.sub(r"https?://\S+", "[link]", t)
    t = re.sub(r"!\[[^\]]*\]\([^)]*\)", "[image]", t)
    # Drop whole lines that cite a criterion number or a WCAG metadata field.
    t = "\n".join(l for l in t.splitlines() if not SC_NUM.search(l) and not META.search(l))
    # Remove distinctive criterion names anywhere. Single common words such as
    # "contrast" or "keyboard" stay, because a real bug report would use them.
    for lvl, name in W.values():
        base = name.split(" (")[0]
        if " " in base or base == "Parsing":
            t = re.sub(re.escape(base), "[criterion name]", t, flags=re.I)
    t = re.sub(r"\bLevel\s+A{1,3}\b|\bWCAG\s*2(\.[0-2])?\s*A{1,3}\b", "WCAG", t)
    return re.sub(r"\n{3,}", "\n\n", t).strip()


pool = [x for x in C if not SKIP.search(x["repo"]) and x["sc"] in W]
random.seed(20261208)
random.shuffle(pool)
per, out = collections.Counter(), []
for x in pool:
    if per[x["repo"]] >= 2:  # at most two reports per repository
        continue
    title, body = strip(x["title"]), strip(x["body"])[:3000]
    if len(body) < 80:  # nothing left to judge from once metadata is removed
        continue
    per[x["repo"]] += 1
    out.append(dict(id=len(out) + 1, url=x["url"], repo=x["repo"], created=x["created"],
                    truth=x["sc"], truth_level=W[x["sc"]][0], title=title, body=body))
    if len(out) == 100:
        break

json.dump(out, open("sample100.json", "w", encoding="utf-8"), indent=1)
print("pool", len(pool), "sample", len(out))
print(collections.Counter(o["truth"] for o in out).most_common(20))
print("leaks", [o["id"] for o in out if SC_NUM.search(o["title"] + o["body"])])
