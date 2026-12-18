"""Fair re-run of the Mozilla accessibility-bug comparison.
Group A: every defect with keyword 'access' in Firefox/Core/Toolkit/DevTools created 2020-2024 (as the scout did).
Baseline: a uniform RANDOM sample of bug IDs across the whole 2020-2024 ID range (not the first 2,000 per year),
filtered to the same products and type=defect, without the 'access' keyword.
Comparison is reweighted to A's product x year x severity-group mix (direct standardisation),
and also reported per severity group. Exact count_only queries give open share for S1/S2 per product x year.
Polite: 1 s between requests, identifying User-Agent."""
import json, time, random, statistics, urllib.request, urllib.parse, sys, os
from datetime import datetime
from collections import defaultdict

B = "https://bugzilla.mozilla.org/rest/bug"
UA = {"User-Agent": "research-script/0.1 (accessibility bug latency study)"}
OUT = os.path.dirname(os.path.abspath(__file__))
NOW = datetime(2026, 12, 7)
PRODS = ["Firefox", "Core", "Toolkit", "DevTools"]
FIELDS = "id,creation_time,cf_last_resolved,resolution,status,keywords,severity,product,component,type"
LO, HI = 1606512, 1939622  # first bug of 2020, last bug of 2024 (checked)


def get(params):
    u = B + "?" + urllib.parse.urlencode(params, doseq=True)
    for k in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=180) as r:
                return json.load(r)
        except Exception as e:
            print("retry", k, e, file=sys.stderr); time.sleep(5 * (k + 1))
    raise RuntimeError(u)


def ts(s): return datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ")


def sevg(s):
    if s in ("S1", "S2", "critical", "major", "blocker"): return "S1/S2"
    if s in ("S3", "normal"): return "S3"
    if s in ("S4", "minor", "trivial"): return "S4"
    return "untriaged"


def stratum(b): return (b["product"], b["creation_time"][:4], sevg(b.get("severity")))


# --- Group A
cache_a = os.path.join(OUT, "moz_access.json")
if os.path.exists(cache_a):
    A = json.load(open(cache_a))
else:
    A, off = [], 0
    while True:
        d = get({"type": "defect", "product": PRODS, "keywords": "access", "keywords_type": "allwords",
                 "chfield": "[Bug creation]", "chfieldfrom": "2020-01-01", "chfieldto": "2024-12-31",
                 "include_fields": FIELDS, "limit": 1000, "offset": off})["bugs"]
        A += d; time.sleep(1)
        if len(d) < 1000: break
        off += 1000
    json.dump(A, open(cache_a, "w"))
A = [b for b in A if "2020" <= b["creation_time"][:4] <= "2024"]
print("access bugs", len(A), file=sys.stderr)

# --- Baseline: random IDs
cache_b = os.path.join(OUT, "moz_random.json")
if os.path.exists(cache_b):
    R = json.load(open(cache_b))
else:
    random.seed(20261207)
    ids = random.sample(range(LO, HI + 1), 40000)
    R = []
    for i in range(0, len(ids), 400):
        chunk = ids[i:i + 400]
        d = get({"id": ",".join(map(str, chunk)), "type": "defect", "product": PRODS, "include_fields": FIELDS,
                 "limit": 1000})["bugs"]
        R += d; time.sleep(1)
        if i % 4000 == 0: print("sampled", i, len(R), file=sys.stderr)
    json.dump(R, open(cache_b, "w"))
Rn = [b for b in R if "access" not in (b.get("keywords") or []) and "2020" <= b["creation_time"][:4] <= "2024"]
print("random baseline defects", len(Rn), "of", len(R), file=sys.stderr)


def metrics(bs):
    fixed = [b for b in bs if b.get("resolution") == "FIXED" and b.get("cf_last_resolved")]
    dfix = [(ts(b["cf_last_resolved"]) - ts(b["creation_time"])).days for b in fixed]
    openb = [b for b in bs if not b.get("resolution")]
    return dict(n=len(bs), open=len(openb), fixed=len(fixed), dfix=dfix)


def summ(name, bs):
    m = metrics(bs); d = m["dfix"]
    return {"group": name, "n": m["n"], "open_share": round(m["open"] / max(1, m["n"]), 3),
            "fixed_share": round(m["fixed"] / max(1, m["n"]), 3),
            "median_days_to_fix": statistics.median(d) if d else None,
            "fixed_over_1y": round(sum(x > 365 for x in d) / max(1, len(d)), 3)}


def wquant(pairs, q):
    pairs = sorted(pairs); tot = sum(w for _, w in pairs); c = 0
    for v, w in pairs:
        c += w
        if c >= q * tot: return v


def standardised(A, R):
    """Baseline metrics reweighted to A's stratum mix."""
    ga, gr = defaultdict(list), defaultdict(list)
    for b in A: ga[stratum(b)].append(b)
    for b in R: gr[stratum(b)].append(b)
    covered = [s for s in ga if len(gr.get(s, [])) >= 5]
    nA = sum(len(ga[s]) for s in covered)
    op = fx = over = 0.0; pairs = []
    for s in covered:
        w = len(ga[s]) / nA; m = metrics(gr[s])
        op += w * m["open"] / m["n"]
        if m["dfix"]:
            for x in m["dfix"]: pairs.append((x, w / len(m["dfix"])))
            over += w * sum(x > 365 for x in m["dfix"]) / len(m["dfix"])
    Acov = [b for s in covered for b in ga[s]]
    return {"A_covered": summ("access (strata with >=5 baseline bugs)", Acov),
            "baseline_reweighted": {"open_share": round(op, 3), "median_days_to_fix": wquant(pairs, 0.5),
                                    "fixed_over_1y_approx": round(over, 3)},
            "A_bugs_dropped_uncovered": len(A) - len(Acov)}


res = {"raw": [summ("access keyword", A), summ("random baseline (no access kw)", Rn)],
       "by_severity": {}, "standardised": standardised(A, Rn)}
for g in ("S1/S2", "S3", "S4", "untriaged"):
    res["by_severity"][g] = [summ("access", [b for b in A if sevg(b.get("severity")) == g]),
                             summ("random", [b for b in Rn if sevg(b.get("severity")) == g])]
# component concentration of A
comp = defaultdict(int)
for b in A: comp[b["product"] + "::" + b["component"]] += 1
res["A_top_components"] = sorted(comp.items(), key=lambda x: -x[1])[:8]

# --- Exact counts for S1/S2 open share (count_only), product x year, access vs not
cache_c = os.path.join(OUT, "moz_counts.json")
if os.path.exists(cache_c):
    C = json.load(open(cache_c))
else:
    C = []
    for p in PRODS:
        for y in range(2020, 2025):
            for kt in ("allwords", "nowords"):
                base = {"type": "defect", "product": p, "keywords": "access", "keywords_type": kt,
                        "severity": ["S1", "S2", "critical", "major", "blocker"],
                        "chfield": "[Bug creation]", "chfieldfrom": f"{y}-01-01", "chfieldto": f"{y}-12-31",
                        "count_only": 1}
                tot = get(base)["bug_count"]; time.sleep(1)
                op = get({**base, "resolution": "---"})["bug_count"]; time.sleep(1)
                C.append({"product": p, "year": y, "access": kt == "allwords", "total": tot, "open": op})
    json.dump(C, open(cache_c, "w"))
acc = [c for c in C if c["access"]]; oth = [c for c in C if not c["access"]]
ta = sum(c["total"] for c in acc); oa = sum(c["open"] for c in acc)
to = sum(c["total"] for c in oth); oo = sum(c["open"] for c in oth)
# reweight "other" open share to access product x year mix
idx = {(c["product"], c["year"]): c for c in oth}
wo = sum(c["total"] / ta * (idx[(c["product"], c["year"])]["open"] / max(1, idx[(c["product"], c["year"])]["total"]))
         for c in acc)
res["exact_S1S2_open"] = {"access": [oa, ta, round(oa / ta, 3)], "other_all": [oo, to, round(oo / to, 3)],
                          "other_reweighted_to_access_mix": round(wo, 3),
                          "by_cell": C}
json.dump(res, open(os.path.join(OUT, "moz_fair_result.json"), "w"), indent=1)
print(json.dumps({k: v for k, v in res.items() if k != "exact_S1S2_open"}, indent=1))
print(json.dumps({k: v for k, v in res["exact_S1S2_open"].items() if k != "by_cell"}, indent=1))
