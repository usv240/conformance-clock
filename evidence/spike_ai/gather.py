"""Spike 1 ground truth: real accessibility bug reports where a human (the auditor or
reporter) named the WCAG success criterion in the issue body. Pre-2023 only, to avoid
AI-written issues. Output: candidates.json (one row per issue naming exactly one SC)."""
import json, re, subprocess, time, sys
VALID = set("""1.1.1 1.2.1 1.2.2 1.2.3 1.2.4 1.2.5 1.3.1 1.3.2 1.3.3 1.3.4 1.3.5 1.4.1 1.4.2 1.4.3 1.4.4
1.4.5 1.4.10 1.4.11 1.4.12 1.4.13 2.1.1 2.1.2 2.1.4 2.2.1 2.2.2 2.3.1 2.4.1 2.4.2 2.4.3 2.4.4 2.4.5
2.4.6 2.4.7 2.5.1 2.5.2 2.5.3 2.5.4 3.1.1 3.1.2 3.2.1 3.2.2 3.2.3 3.2.4 3.3.1 3.3.2 3.3.3 3.3.4
4.1.1 4.1.2 4.1.3""".split())
SC = re.compile(r'(?<![\d.])([1-4]\.[1-5]\.\d{1,2})(?![\d.]?\d)')
QUERIES = ['"success criterion" is:issue created:{r}',
           '"WCAG 2.1" "fail" is:issue created:{r}',
           '"WCAG" "audit" is:issue label:accessibility created:{r}',
           '"WCAG" is:issue label:a11y created:{r}']
RANGES = ["2018-01-01..2019-12-31", "2020-01-01..2020-12-31", "2021-01-01..2021-12-31", "2022-01-01..2022-12-31"]
seen = {}
for q in QUERIES:
    for r in RANGES:
        for page in range(1, 11):
            try:
                res = subprocess.run(["gh", "api", "-X", "GET", "search/issues", "-f", "q=" + q.format(r=r),
                                  "-f", "per_page=100", "-f", f"page={page}"], capture_output=True, text=True, encoding="utf-8", timeout=60)
            except subprocess.TimeoutExpired:
                print("timeout", q, r, page, file=sys.stderr, flush=True); continue
            time.sleep(2.2)  # search API: 30 requests/minute
            if res.returncode:
                print("stop", q, r, page, res.stderr[:120], file=sys.stderr); break
            items = json.loads(res.stdout)["items"]
            for it in items:
                body = it.get("body") or ""
                scs = {m for m in SC.findall(body + " " + it["title"]) if m in VALID}
                if len(scs) == 1 and len(body) > 150 and "pull_request" not in it:
                    seen[it["html_url"]] = dict(url=it["html_url"], title=it["title"], body=body[:4000],
                                                sc=scs.pop(), created=it["created_at"],
                                                repo=it["repository_url"].split("repos/")[1])
            if len(items) < 100: break
        print(q, r, "running total", len(seen), file=sys.stderr, flush=True)
json.dump(list(seen.values()), open("candidates.json", "w", encoding="utf-8"), indent=1)
print("candidates", len(seen))
