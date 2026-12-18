"""Make jac_slim.json from jac_full.json.

jac_full.json is the full pull of 567 public accessibility bugs from jira.atlassian.com. It holds
other people's summaries and descriptions, so it stays out of the public repository. The slim file
keeps only what due_date_counts.py counts: the key, three dates, and one true or false per bug.
Run: python slim_jac.py
"""
import json
import re

WORD = re.compile(r"accessib|a11y|wcag|screen ?reader|keyboard|contrast|aria|voiceover|nvda|jaws|focus", re.I)

issues = json.load(open("jac_full.json", encoding="utf-8"))
slim = []
for i in issues:
    f = i["fields"]
    slim.append({
        "key": i["key"],
        "fields": {
            "created": f["created"],
            "duedate": f.get("duedate"),
            "resolutiondate": f.get("resolutiondate"),
            "has_word": bool(WORD.search((f.get("summary") or "") + " " + (f.get("description") or ""))),
        },
    })
json.dump(slim, open("jac_slim.json", "w", encoding="utf-8"), indent=0)
print(f"Wrote {len(slim)} rows to jac_slim.json")
