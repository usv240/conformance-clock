# Conformance Clock

Every accessibility bug gets a fix-by date, and your public accessibility statement always matches what Jira proves.

Conformance Clock is a Forge app for Jira Cloud, built for Codegeist 2026 (Apps for Software Teams).

- **Site, with the date rule to try:** https://usv240.github.io/conformance-clock/
- **Judges' guide (install, sample data, removal):** [TESTING.md](TESTING.md)
- **Submission text and evidence:** [DEVPOST.md](DEVPOST.md)
- **Privacy:** https://usv240.github.io/conformance-clock/#privacy
- **Questions and support:** https://github.com/usv240/conformance-clock/issues

## What it does

1. **A person confirms the WCAG criterion.** The issue panel shows up to three AI suggestions (optional, off by default). Each one comes with the criterion's own W3C text and level. A person confirms one, picks another, or marks the bug **Not a WCAG failure**.
2. **Code sets the fix-by date.** A policy table maps the level and the user journey to a number of days. The default is 14 days for Level A on a critical journey, 30 for A elsewhere and for AA on a critical journey, and 60 for AA elsewhere. The app writes the date to its own read-only field, "Clock: fix by", so JQL, boards and filters can use it.
3. **A daily check watches the clock.** It posts one comment when a bug is 7 days from its date, one on the day it is due, and one when it is overdue. Priority, assignee, status and resolution stay with your team.
4. **The statement is locked to the open bugs.** The app drafts an accessibility statement in the structure of the EU model statement. "Fully conformant" cannot be chosen while any confirmed Level A or AA failure is open, or while any accessibility bug on the clock has not been assessed yet. Every row needs a named person's sign-off before publishing. When a bug changes, the published version is marked for review.
5. **Agents can ask.** A Rovo agent, two Rovo actions (also served as MCP tools) and a developer API answer "is checkout clear to ship?" with facts. They report, and the release decision stays with the team.

   On 20 Dec 2026 an outside MCP client (`scripts/mcp-client.mjs`, official MCP TypeScript SDK) called `conformance-status` on production 3.10.0 and got the same failure and date as the app: LWSS-1, WCAG 1.3.1, fix by 14 Dec 2026. The transcript is `evidence/screenshots-public/14-mcp-client.txt`.

Checklists on stories and workflow gates work before a failure exists, and report builders work after an audit is written up. Conformance Clock covers the stretch in between: from the day a person confirms a failure to the day it is fixed.

## Repository layout

| Path | What is there |
|---|---|
| `app/` | The Forge app: `manifest.yml`, `src/`, tests |
| `app/src/domain/` | Pure rules with no Forge calls: policy, dates, statement lock, sweep, CSV, budget, AI prompt and scorer, personal data rules |
| `app/src/platform/` | The guarded Jira client (four write routes only), storage, the budgeted Forge LLM call and the personal data report call |
| `app/src/services/` | Use cases: clock, statement, seed, API keys, accuracy run, personal data report |
| `app/src/handlers/` | Forge entry points: resolvers, triggers, queue consumer, actions, web triggers |
| `app/src/frontend/` | UI Kit issue panel and project page (7 tabs) |
| `app/test/` | `node:test` suites in 8 files: domain, statement lock, safety, copy, accuracy, public page accessibility, the spending meter, personal data |
| `site/` | The public page, served by GitHub Pages |
| `data/`, `evidence/` | The scripts behind every figure in DEVPOST.md, and their result files |
| `evidence/screenshots-public/` | The 14 screenshots, cropped to the space and the app, and the MCP client transcript |
| `scripts/` | The script that makes the public screenshot copies, and `mcp-client.mjs`, the plain MCP client used for the outside call |
| `skills/conformance-clock/SKILL.md` | An open-source skill file that teaches any MCP client (Claude, Cursor and others) to use the two Conformance Clock tools well |

## Run the checks

```bash
cd app
npm install
npm test          # 88 tests: domain rules, the statement lock, safety guards, copy rules, accuracy scorer, public page accessibility, the spending meter, personal data
npx forge lint    # no issues found (Forge CLI 16.2.0; the manifest includes the app.rovo field Atlassian requires from 5 Jan 2027)
```

## Deploy

```bash
cd app
forge deploy -e development
forge install -e development --site <your-site>.atlassian.net --product jira
```

The app needs five scopes, all explained in [TESTING.md](TESTING.md#why-each-scope).

## Safety rules the tests enforce

- The Jira client allows only four write routes:
  - the app's own field value;
  - the app's own issue property;
  - comments;
  - creating an issue, as the signed-in user, with only a summary, description, labels and issue type. This is used by the sample seed and the CSV import.

  A test fails the build if any file other than the client calls Jira, or if the client gains another write route.
- UI resolvers, Rovo actions and MCP tools search and read work items as the signed-in person, so Jira's own permissions decide what each person sees. A few lookups that reveal no work item content (display names, the space's work types, the app's own field and property) are made as the app. Resolvers take the project from the Forge context, never from the request. A test fails the build otherwise.
- "Fully conformant" is locked while a confirmed Level A or AA failure is open or a bug on the clock is unassessed. This is enforced when saving and when publishing, and `test/statement.test.js` runs both with Jira mocked.
- Only the UI resolvers can change a statement. Rovo, MCP, triggers and web triggers are read-only, and a test checks the imports of each handler.
- Every Forge LLM call goes through one function that checks the budget first: AI off by default, and at most $1.00 per site per UTC day.
- The app stores Atlassian account IDs only, never names or email addresses. A weekly job reports them to Atlassian and replaces a closed account's ID with a marker in every stored record. A test fails the build if a new stored field holding an account ID is left out of that job.
- The copy test fails on emoji, on em or en dashes, on "wrong", "error" or "mistake" in customer copy, and on headings that are not in sentence case.

## Data and evidence

All sample data is constructed and labelled "sample": the Larkspur Outfitters shop, its 12 bugs and the 5-row sample audit CSV. Each sample bug is modelled on a cited real public bug report.

The evidence figures come from public trackers: Atlassian's public Jira, Mozilla Bugzilla, and VS Code on GitHub. The method and limits for each are in [DEVPOST.md](DEVPOST.md#evidence).

- `data/due_date_counts.py` prints every Atlassian figure. It reads `data/jac_slim.json`: 567 public bugs, each with only its key, three dates and one true or false. The full pull holds other people's bug text, so it is not in this repository; `data/slim_jac.py` shows how the slim file is made from it.
- `evidence/jac_fair.py`, `evidence/moz_fair.py` and `evidence/gh_fair.py` fetch from the public trackers and write the `*_result.json` files beside them. The raw downloads they cache are not in this repository; running the scripts fetches them again.
- `evidence/spike_ai/` holds the day-1 accuracy test: the frozen answer key and its hash, the inputs with every criterion number removed, each model's answers, the scorer and the results.
- `app/src/seed/accuracySet.js` is the same 83 reports, built into the app for the one-button rerun. They are public GitHub bug reports from 2018 to 2022, quoted as their authors wrote them, from the projects linked in `evidence/spike_ai/ground_truth.json`. Thank you to those projects and reporters.

## Screenshots

`evidence/screenshots-public/` holds the 14 screenshots listed in DEVPOST.md. They are cropped to the space and the app, and the display name of the person who signed or reported is covered with a plain bar. Nothing else in them is changed. `scripts/public_screenshots.py` makes them from the originals.

## License

MIT
