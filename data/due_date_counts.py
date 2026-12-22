"""Recompute the Atlassian public Jira figures quoted in the README, the Overview tab and the site.

Input:  jac_slim.json, 567 accessibility bugs pulled from jira.atlassian.com (public issues).
        Each row keeps only the key, the created, due and resolution dates, and whether the
        summary or description has an accessibility word. The full pull (jac_full.json) holds
        other people's text, so it is not in the public repository; slim_jac.py makes the slim
        file from it, and this script uses the full pull when it is present.
Output: counts printed to the screen. Run: python data/due_date_counts.py (from any folder)

"Open" means the issue has no resolution date. "Dated" means it has a due date now.
This shows an association, not a cause: teams may set a due date only when a fix is already planned.
"""
import json
import os
import re
from collections import Counter

# Read the data files next to this script, wherever it is run from.
os.chdir(os.path.dirname(os.path.abspath(__file__)))

SOURCE = "jac_full.json" if os.path.exists("jac_full.json") else "jac_slim.json"
issues = json.load(open(SOURCE, encoding="utf-8"))
WORD = re.compile(r"accessib|a11y|wcag|screen ?reader|keyboard|contrast|aria|voiceover|nvda|jaws|focus", re.I)


def is_open(i):
    return i["fields"].get("resolutiondate") is None


def dated(i):
    return i["fields"].get("duedate") is not None


def year(i):
    return i["fields"]["created"][:4]


def project(i):
    return i["key"].split("-")[0]


def has_word(i):
    f = i["fields"]
    if "has_word" in f:
        return f["has_word"]
    return bool(WORD.search((f.get("summary") or "") + " " + (f.get("description") or "")))


def share(group):
    still_open = sum(1 for i in group if is_open(i))
    pct = 100 * still_open / len(group) if group else 0
    return f"{still_open} of {len(group)} still open ({pct:.1f}%)"


created = sorted(i["fields"]["created"][:10] for i in issues)
print(f"Bugs: {len(issues)}, created {created[0]} to {created[-1]}")
print("By year:", dict(sorted(Counter(year(i) for i in issues).items())))

with_date = [i for i in issues if dated(i)]
without = [i for i in issues if not dated(i)]
from_2024 = [i for i in without if year(i) >= "2024"]
print("\nAll projects")
print("  with a due date:              ", share(with_date))
print("  without, created from 2024:   ", share(from_2024))
worded = [i for i in from_2024 if has_word(i)]
print("  same, with an accessibility word in the text:", share(worded))
print("  2026 only, with a due date:   ", share([i for i in with_date if year(i) == "2026"]))
print("  2026 only, without:           ", share([i for i in without if year(i) == "2026"]))

print("\nWhere the dated bugs are:", dict(Counter(project(i) for i in with_date).most_common()))

# The fair comparison: inside the projects that hold nearly all the dated bugs.
conf = [i for i in issues if project(i).startswith("CONF")]
print("\nConfluence only (CONFCLOUD and CONFSERVER)")
print("  with a due date:   ", share([i for i in conf if dated(i)]))
print("  without a due date:", share([i for i in conf if not dated(i)]))
for p in ("CONFCLOUD", "CONFSERVER"):
    grp = [i for i in issues if project(i) == p]
    print(f"  {p}: dated {share([i for i in grp if dated(i)])}; undated {share([i for i in grp if not dated(i)])}")

rest = [i for i in issues if not project(i).startswith("CONF")]
print("\nEvery other project")
print("  with a due date:   ", share([i for i in rest if dated(i)]))
print("  without a due date:", share([i for i in rest if not dated(i)]))

# How many of the dated bugs had their due date set on the day they were raised.
# due_changelog.json holds, for each of the 84 dated bugs, when the due date was first set.
changes = json.load(open("due_changelog.json", encoding="utf-8"))
same_day = sum(1 for c in changes if c.get("due_set_days") == 0)
print(f"\nDated when raised: {same_day} of {len(changes)}")
