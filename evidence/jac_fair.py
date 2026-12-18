"""Second source: Atlassian's own public Jira (jira.atlassian.com). Bugs with "Bug Type" = Accessibility
vs other bugs in the same project, creation year and priority.
Exact counts per stratum (count queries) for open share; random-offset samples of resolved bugs per stratum
for time to resolution. Polite: 1 s between requests."""
import json, time, random, statistics, urllib.request, urllib.parse, os, sys
from datetime import datetime
from collections import defaultdict

OUT = os.path.dirname(os.path.abspath(__file__))
UA = {"User-Agent": "research-script/0.1 (accessibility bug latency study)", "Accept": "application/json"}
NOW = datetime(2026, 12, 7)


def search(jql, start=0, n=100, fields="project,created,resolutiondate,resolution,priority,status"):
    u = "https://jira.atlassian.com/rest/api/2/search?" + urllib.parse.urlencode(
        {"jql": jql, "startAt": start, "maxResults": n, "fields": fields})
    for k in range(4):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=90)); time.sleep(1)
            return d
        except Exception as e:
            print("retry", e, file=sys.stderr); time.sleep(5 * (k + 1))
    raise RuntimeError(jql)


def ts(s): return datetime.strptime(s[:19], "%Y-%m-%dT%H:%M:%S")


cache = os.path.join(OUT, "jac_a11y.json")
if os.path.exists(cache):
    A = json.load(open(cache))
else:
    A, s = [], 0
    while True:
        d = search('"Bug Type" = Accessibility ORDER BY key', s)
        A += d["issues"]; s += 100
        if s >= d["total"]: break
    json.dump(A, open(cache, "w"))


def row(i):
    f = i["fields"]
    return {"key": i["key"], "proj": f["project"]["key"], "year": f["created"][:4],
            "prio": (f.get("priority") or {}).get("name"), "created": f["created"],
            "resolved": f.get("resolutiondate"), "res": (f.get("resolution") or {}).get("name")}


A = [row(i) for i in A]
yrs = defaultdict(int)
for a in A: yrs[a["year"]] += 1
print("a11y by year", dict(sorted(yrs.items())), file=sys.stderr)
A = [a for a in A if "2020" <= a["year"] <= "2025"]
strata = defaultdict(list)
for a in A: strata[(a["proj"], a["year"], a["prio"])].append(a)
print("strata", len(strata), "a11y bugs", len(A), file=sys.stderr)

bcache = os.path.join(OUT, "jac_base.json")
BASE = json.load(open(bcache)) if os.path.exists(bcache) else {}
for (p, y, pr), lst in strata.items():
    k = f"{p}|{y}|{pr}"
    if k in BASE: continue
    q = (f'project = "{p}" AND issuetype = Bug AND ("Bug Type" != Accessibility OR "Bug Type" is EMPTY) '
         f'AND created >= "{y}-01-01" AND created < "{int(y) + 1}-01-01" AND '
         + (f'priority = "{pr}"' if pr else 'priority is EMPTY'))
    tot = search(q, 0, 0)["total"]
    op = search(q + " AND resolution is EMPTY", 0, 0)["total"]
    fq = q + " AND resolution = Fixed"
    nf = search(fq, 0, 0)["total"]
    samp = []
    if nf:
        random.seed(hash(k) % 10000)
        for off in sorted(random.sample(range(nf), min(3, max(1, nf // 50)) if nf > 50 else 1)):
            samp += [row(i) for i in search(fq + " ORDER BY key", max(0, min(off, nf - 50)), 50)["issues"]]
    BASE[k] = {"tot": tot, "open": op, "fixed_n": nf, "sample": samp}
    json.dump(BASE, open(bcache, "w"))


def days(r): return (ts(r["resolved"]) - ts(r["created"])).days


# weighted comparison
aopen = sum(1 for a in A if not a["res"]) / len(A)
afix = [days(a) for a in A if a["res"] == "Fixed" and a["resolved"]]
bopen = 0.0; pairs = []; cov = 0
for (p, y, pr), lst in strata.items():
    b = BASE[f"{p}|{y}|{pr}"]
    if b["tot"] < 5: continue
    cov += len(lst)
for (p, y, pr), lst in strata.items():
    b = BASE[f"{p}|{y}|{pr}"]
    if b["tot"] < 5: continue
    w = len(lst) / cov
    bopen += w * b["open"] / b["tot"]
    ds = [days(r) for r in {r["key"]: r for r in b["sample"]}.values() if r["resolved"]]
    for d in ds: pairs.append((d, w / len(ds)))
pairs.sort(); tw = sum(w for _, w in pairs); c = 0; med = None
for d, w in pairs:
    c += w
    if c >= tw / 2: med = d; break
Acov = [a for (p, y, pr), lst in strata.items() if BASE[f"{p}|{y}|{pr}"]["tot"] >= 5 for a in lst]
afixc = [days(a) for a in Acov if a["res"] == "Fixed" and a["resolved"]]
res = {"a11y_bugs_2020_2025": len(A), "a11y_covered": len(Acov),
       "a11y_open_share": round(sum(1 for a in Acov if not a["res"]) / len(Acov), 3),
       "other_open_share_matched": round(bopen, 3),
       "a11y_median_days_to_fixed": statistics.median(afixc) if afixc else None, "a11y_fixed_n": len(afixc),
       "other_median_days_to_fixed_matched": med,
       "a11y_resolutions": dict(sorted(((r, sum(1 for a in Acov if a['res'] == r)) for r in set(a['res'] for a in Acov)), key=lambda x: -x[1])),
       "a11y_by_prio": {pr: sum(1 for a in Acov if a["prio"] == pr) for pr in set(a["prio"] for a in Acov)},
       "a11y_open_median_age_days": statistics.median([(NOW - ts(a["created"])).days for a in Acov if not a["res"]]) if any(not a["res"] for a in Acov) else None}
json.dump(res, open(os.path.join(OUT, "jac_fair_result.json"), "w"), indent=1)
print(json.dumps(res, indent=1))
