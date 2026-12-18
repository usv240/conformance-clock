"""Second source: GitHub. Are bugs labelled accessibility left open longer than other bugs in the same repo?
Per repo, issues created 2020-2024.
(1) Exact open share by creation year from the search API (total_count), a11y-bug vs other-bug, year-standardised.
(2) Median days to close (state_reason COMPLETED) for a11y bugs (all, via search) vs a UNIFORM RANDOM sample of
    issue numbers fetched by GraphQL (not 'first N'), year-standardised.
Polite: ~2.5 s between search calls (limit 30/min), via the gh CLI."""
import json, subprocess, time, random, statistics, os, sys
from datetime import datetime
from collections import defaultdict

OUT = os.path.dirname(os.path.abspath(__file__))
REPOS = {  # repo: (a11y label, bug label)
    "microsoft/vscode": ("accessibility", "bug"),
    "WordPress/gutenberg": ("[Focus] Accessibility (a11y)", "[Type] Bug"),
    "grafana/grafana": ("area/accessibility", "type/bug"),
    "home-assistant/frontend": ("Accessibility", "Bug"),
    "mastodon/mastodon": ("accessibility", "bug"),
}
YEARS = range(2020, 2025)


def gh(args, inp=None):
    for k in range(4):
        p = subprocess.run(["gh"] + args, capture_output=True, text=True, input=inp, encoding="utf-8")
        if p.returncode == 0: return json.loads(p.stdout)
        print("retry", k, p.stderr[:200], file=sys.stderr); time.sleep(20 * (k + 1))
    raise RuntimeError(args)


def search_count(q):
    d = gh(["api", "-X", "GET", "search/issues", "-f", f"q={q}", "-f", "per_page=1"]); time.sleep(2.5)
    return d["total_count"]


def lab(x): return f'label:"{x}"'


def ts(s): return datetime.strptime(s, "%Y-%m-%dT%H:%M:%SZ")


res = {}
cache = os.path.join(OUT, "gh_cache.json")
C = json.load(open(cache)) if os.path.exists(cache) else {}
for repo, (a11y, bug) in REPOS.items():
    if repo in C: continue
    r = {"counts": [], "a11y_closed": [], "random": []}
    for y in YEARS:
        base = f"repo:{repo} is:issue {lab(bug)} created:{y}-01-01..{y}-12-31"
        row = {"year": y}
        row["a_tot"] = search_count(f"{base} {lab(a11y)}")
        row["a_open"] = search_count(f"{base} {lab(a11y)} is:open")
        row["o_tot"] = search_count(f"{base} -{lab(a11y)}")
        row["o_open"] = search_count(f"{base} -{lab(a11y)} is:open")
        r["counts"].append(row)
    # all closed a11y bugs (completed), via search pages
    q = f"repo:{repo} is:issue {lab(bug)} {lab(a11y)} is:closed reason:completed created:2020-01-01..2024-12-31"
    for page in range(1, 11):
        d = gh(["api", "-X", "GET", "search/issues", "-f", f"q={q}", "-f", "per_page=100", "-f", f"page={page}"])
        time.sleep(2.5)
        r["a11y_closed"] += [(i["created_at"], i["closed_at"]) for i in d["items"]]
        if len(d["items"]) < 100: break
    # number range for 2020-2024
    def edge(order):
        d = gh(["api", "-X", "GET", "search/issues", "-f",
                f"q=repo:{repo} created:2020-01-01..2024-12-31", "-f", "sort=created", "-f", f"order={order}",
                "-f", "per_page=1"]); time.sleep(2.5)
        return d["items"][0]["number"]
    lo, hi = edge("asc"), edge("desc")
    random.seed(hash(repo) % 1000 + 7)
    nums = random.sample(range(lo, hi + 1), min(6000, hi - lo + 1))
    owner, name = repo.split("/")
    for i in range(0, len(nums), 100):
        parts = [f'n{n}: issueOrPullRequest(number:{n}){{... on Issue{{createdAt closedAt stateReason '
                 f'labels(first:30){{nodes{{name}}}}}}}}' for n in nums[i:i + 100]]
        qq = f'query{{repository(owner:"{owner}",name:"{name}"){{{" ".join(parts)}}}}}'
        p = subprocess.run(["gh", "api", "graphql", "-f", f"query={qq}"], capture_output=True, text=True,
                           encoding="utf-8")
        try:
            data = json.loads(p.stdout)["data"]["repository"]
        except Exception:
            print("gql fail", p.stderr[:200], file=sys.stderr); time.sleep(10); continue
        for v in data.values():
            if v and v.get("createdAt"):
                labels = [x["name"] for x in v["labels"]["nodes"]]
                if bug in labels and a11y not in labels:
                    r["random"].append((v["createdAt"], v["closedAt"], v["stateReason"]))
        time.sleep(1)
    C[repo] = r
    json.dump(C, open(cache, "w"))
    print("done", repo, len(r["a11y_closed"]), len(r["random"]), file=sys.stderr)

summary = {}
for repo, r in C.items():
    ct = r["counts"]
    at = sum(c["a_tot"] for c in ct); ao = sum(c["a_open"] for c in ct)
    ot = sum(c["o_tot"] for c in ct); oo = sum(c["o_open"] for c in ct)
    w_other = sum(c["a_tot"] / at * c["o_open"] / max(1, c["o_tot"]) for c in ct) if at else None
    da = [(ts(b) - ts(a)).days for a, b in r["a11y_closed"] if a[:4] <= "2024"]
    # random baseline: closed & completed, weight by a11y year mix
    ay = defaultdict(int)
    for a, b in r["a11y_closed"]: ay[a[:4]] += 1
    byy = defaultdict(list)
    for a, b, s in r["random"]:
        if b and s == "COMPLETED" and "2020" <= a[:4] <= "2024": byy[a[:4]].append((ts(b) - ts(a)).days)
    pairs = []
    for y, n in ay.items():
        if byy.get(y):
            for d in byy[y]: pairs.append((d, n / len(byy[y])))
    pairs.sort(); tot = sum(w for _, w in pairs); c = 0; wmed = None
    for d, w in pairs:
        c += w
        if c >= tot / 2: wmed = d; break
    rb = [d for v in byy.values() for d in v]
    summary[repo] = {"a11y_bugs": at, "a11y_open_share": round(ao / at, 3) if at else None,
                     "other_bugs": ot, "other_open_share": round(oo / ot, 3) if ot else None,
                     "other_open_share_year_std": round(w_other, 3) if w_other is not None else None,
                     "a11y_median_days_to_close": statistics.median(da) if da else None, "a11y_closed_n": len(da),
                     "a11y_over_1y": round(sum(x > 365 for x in da) / max(1, len(da)), 3),
                     "random_bug_median_days_to_close_year_std": wmed, "random_bug_closed_n": len(rb),
                     "random_over_1y": round(sum(x > 365 for x in rb) / max(1, len(rb)), 3)}
json.dump(summary, open(os.path.join(OUT, "gh_fair_result.json"), "w"), indent=1)
print(json.dumps(summary, indent=1))
