# Conformance Clock

Every accessibility bug gets a fix-by date, and your public accessibility statement always matches what Jira shows.

Conformance Clock is a Forge app for Jira Cloud. It was built for Codegeist 2026, in the Apps for Software Teams category, and submitted to the Atlassian Marketplace on 20 Dec 2026.

- **Try it:** [install link](#install-and-try-it) and the judges' guide, [TESTING.md](TESTING.md)
- **Site:** https://usv240.github.io/conformance-clock/
- **Demo video:** linked here once it is uploaded
- **Devpost:** https://codegeist2026.devpost.com/
- **Marketplace:** submitted 20 Dec 2026, review ticket [ECOHELP-200541](https://ecosystem.atlassian.net/browse/ECOHELP-200541)
- **Privacy:** https://usv240.github.io/conformance-clock/#privacy
- **Support:** https://github.com/usv240/conformance-clock/issues

## Who it is for

The person who signs an accessibility statement for an online shop, a bank or a public-sector site, usually an accessibility lead or a product owner, and the Jira team that fixes the bugs behind it.

## The problem

Since 28 June 2025 the European Accessibility Act ([Directive (EU) 2019/882](https://eur-lex.europa.eu/eli/dir/2019/882/oj)) has covered online shops, consumer banking, e-books, transport and communications services sold in the EU. EU public bodies must already publish an accessibility statement and keep it up to date ([Directive (EU) 2016/2102](https://eur-lex.europa.eu/eli/dir/2016/2102/oj), with the model statement in [Implementing Decision (EU) 2018/1523](https://eur-lex.europa.eu/eli/dec_impl/2018/1523/oj)). Conformance is measured against [WCAG 2.2](https://www.w3.org/TR/WCAG22/), the W3C accessibility standard.

Those statements are written once, far from the backlog. So a statement can say "fully conformant" while a checkout bug that fails WCAG at Level A, its most basic level, sits open in Jira.

What we found in public trackers (scripts and results are in this repository, see [Research and evidence](#research-and-evidence)):

| Source | Finding |
|---|---|
| Atlassian's public Jira | Confluence accessibility bugs **with a due date: 6.8% still open** (5 of 73, about 1 in 15). **Without one: 67.9%** (38 of 56, about 2 in 3). |
| Atlassian's public Jira | Accessibility bugs are already High or Highest priority 47.5% of the time (155 of 326), yet 30.1% are still open against 19.4% of similar other bugs. Priority is not the gap; an owned date is. |
| Mozilla Bugzilla | Serious (S1 or S2) accessibility bugs: 17.3% still open (29 of 168) against 2.8% of other S1 or S2 bugs. |
| VS Code on GitHub | 72 bugs carry an `accessibility-sla` deadline label. 70 have closed, a median 11 days after the label, and 51 of 72 closed within 30 days. |

These are associations, not proof that a date causes a fix. The limits of each are listed with the scripts below.

## What it does

1. **A person confirms the WCAG criterion.** The issue panel shows each WCAG 2.2 criterion with its W3C text, level and a link to "Understanding" on w3.org. A person confirms one, or marks the bug "Not a WCAG failure".
2. **Code sets the fix-by date.** A policy table maps the level and the user journey to a number of days: by default 14 days for Level A on a critical journey (sign-in, checkout, payment, account), 30 for Level A elsewhere and for AA on a critical journey, and 60 for AA elsewhere. The count starts on the day the team first knew: the day an audit found the problem, or the day the bug was raised. The date goes into the app's own read-only field, "Clock: fix by", so JQL, boards and filters can use it. Dates can be extended with a reason, which is logged.
3. **A daily check watches the clock.** It comments at 7 days left, on the due day and once the date passes. Priority, assignee, status and resolution stay with the team.
4. **The statement is locked to the backlog.** The app drafts an accessibility statement in the structure of the EU model statement. "Fully conformant" cannot be chosen while a confirmed Level A or AA failure is open or a bug on the clock is not assessed yet. The lock is in server code, when saving and when publishing.
5. **Every row is signed.** Each open failure is a statement row that needs a named person's sign-off. Editing a row clears its signature. Publishing freezes a numbered version.
6. **The statement stays honest.** When a tracked bug is fixed, reopened or relabelled, or a promised date passes, the Overview shows "Statement vN needs review" in red. Publishing a new version turns it back to "matches Jira" in green.
7. **A public statement page.** The latest published version is served as plain HTML with no sign-in, with each known issue and its fix-by date. **Show as Markdown** gives the same text to paste into your own site.
8. **Bring your own audit.** Paste an audit as CSV. A `found_on` column starts each clock on the day the audit found the problem, not the day of import.
9. **Agents can ask.** A Rovo agent and the same two actions as MCP tools answer "is checkout clear to ship?" and "why is this bug due then?" with issue keys, criteria and dates. A developer API with hashed keys does the same for release pipelines. They report facts; the team decides.
10. **Optional AI suggestions, off by default.** Forge LLM (Claude Haiku 5.5) can suggest up to three criteria, each with the sentence of the report behind it, and a "second opinion" that argues between the top two. A person always confirms. AI never sets a date. Spending is capped at $1.00 per site per day, in code.

## Architecture

```mermaid
flowchart LR
  subgraph Jira["Jira Cloud"]
    Panel["Issue panel<br/>confirm the criterion"]
    Page["Project page<br/>Overview, Clock, Statement,<br/>Policy, Import, Developer API, Health"]
    Field["Custom field<br/>Clock: fix by"]
    Events["Issue created and<br/>issue updated events"]
  end

  subgraph App["Conformance Clock on Forge"]
    Rules["Resolvers and rules<br/>policy, dates, statement lock"]
    Daily["Scheduled trigger<br/>daily check"]
    Store[("Forge storage<br/>policy, versions, sign-offs,<br/>API keys, audit log")]
    LLM["Forge LLM<br/>optional, off by default"]
    Actions["Rovo actions<br/>Conformance status,<br/>Explain fix-by date"]
    Web["Web triggers<br/>public statement page,<br/>developer API"]
  end

  Rovo["Rovo agent"]
  MCP["MCP clients<br/>via rovo:mcp"]
  Public["Anyone reading<br/>the statement"]
  CI["Release pipelines"]

  Panel --> Rules
  Page --> Rules
  Rules --> Field
  Rules --> Store
  Rules -.-> LLM
  Events --> Rules
  Daily --> Rules
  Rovo --> Actions
  MCP --> Actions
  Actions --> Rules
  Public --> Web
  CI --> Web
  Web --> Store
```

- Code sets every date and the statement lock. Forge LLM only suggests, and only when it is turned on.
- The app writes to Jira in four ways only: its own field, its own `clock` issue property (indexed for JQL), comments, and new issues from the sample or a CSV import. It never changes priority, assignee, status or resolution.
- Rovo actions, MCP tools and resolvers read work items as the person asking, so Jira's own permissions decide what each person sees. Rovo, MCP, triggers and web triggers cannot change a statement.
- Two smaller pieces are not drawn: a Forge queue recomputes dates after a large policy change, and a weekly scheduled trigger reports stored account IDs to Atlassian for personal data handling. The app stores account IDs only, never names or emails.

## Install and try it

**Install link (production):** [Install Conformance Clock on your Jira site](https://developer.atlassian.com/console/install/862bc5fb-53f8-428d-9796-b31a5c0abf02?signature=AYABeFOp4zax0iHHr7agxdjtN%2BYAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBCiWV%2BxYaMJq%2BfDsKSBAGbAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJwMzeG8ssUc7uxwaQIBEIA7HS7p3Dfc%2FFYi%2F5AxerHnEmTJD15h0YxhyeheF4iLZL0FUMVeTqSQdLFeIjRot%2BKvqw0RrQM4wtuw75kAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHOklCKaj%2FfnqhnnYDHUihDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM1ReVfS3BGymHtzpSAgEQgDuuCebp2gSsZkJQjoETuqcaiAsR9CUwDgg1dJy1Uht8wECfuu%2BXlf%2BTQnglClnRVrgMPJfrVYgLGLU4QQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAc9gEOj7vLBQmdZR9YXnSQcAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzv4rbFxROkNjLNjV0CARCAO0NRHaWBB%2FsCRL70dWe0FOXkRCBVykmzB7w6li%2FRAlG8JG6NpqpM%2BqnsH9KVNAYSN%2B4XsnoA%2BatyUX1xAgAAAAAMAAAQAAAAAAAAAAAAAAAAAC5khkGWYK66x7r%2BLcZjHYD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIuN%2BN%2BLvoELKsgP%2BcDNhIx0ZIBJgZzKijXXnmLGsR9TwWr9STcxHf44H%2F2NWoGRJuPXPQG%2BiZz8lApj99bVhOGvsM%3D&product=jira)

The 5-minute path, in short (full steps, scopes and removal are in [TESTING.md](TESTING.md)):

1. Install the app, then create a Scrum space with "sample" in its name. The app only loads sample data into such a space.
2. Add the **Conformance Clock** tab to the space (press **+** at the end of the tab bar, then **Apps**), open **Import** and choose **Load 12 sample bugs**.
3. Open **Statement** and try **Fully conformant**. It is disabled: 12 bugs have not been assessed yet.
4. Open the bug "Checkout: card expiry month and year are announced as two unlabeled text boxes", open the **Conformance Clock** panel, pick **1.3.1** and **Checkout**, and confirm. It gets a 14-day date counted from the day the sample audit found it, 20 days ago, so it is already overdue.
5. Back on **Statement**, the bug is now a row that needs a sign-off before anything can be published.
6. Open **Health** and choose **Run the check now**. The bug gets a comment that its date has passed. Its priority is untouched.

The Rovo agent, MCP setup, developer API and AI suggestions each have a section in [TESTING.md](TESTING.md).

### Run the code checks

```bash
cd app
npm install
npm test
npx forge lint
```

### Deploy your own copy

```bash
cd app
forge register
forge deploy -e development
forge install -e development --site <your-site>.atlassian.net --product jira
```

## Research and evidence

Every figure above was computed by us from public trackers. The raw pulls hold other people's bug text, so this repository carries slim copies and the scripts that fetch the rest again.

| Figure | Script | Result |
|---|---|---|
| Atlassian due date comparison (567 accessibility bugs created 22 Dec 2023 to 4 Dec 2026) | [`data/due_date_counts.py`](data/due_date_counts.py), slim file made by [`data/slim_jac.py`](data/slim_jac.py) | [`data/jac_slim.json`](data/jac_slim.json), [`data/due_changelog.json`](data/due_changelog.json) |
| Atlassian priority and open share (360 accessibility bugs, 2020 to 2025, matched by product and year) | [`evidence/jac_fair.py`](evidence/jac_fair.py) | [`evidence/jac_fair_result.json`](evidence/jac_fair_result.json) |
| Mozilla Bugzilla, serious bugs from 2020 | [`evidence/moz_fair.py`](evidence/moz_fair.py) | [`evidence/moz_fair_result.json`](evidence/moz_fair_result.json), [`evidence/moz_counts.json`](evidence/moz_counts.json) |
| VS Code `accessibility-sla` label (since 14 Oct 2021) | [`data/sla_events.py`](data/sla_events.py) | [`data/sla_events.json`](data/sla_events.json) |
| Supporting check: GitHub accessibility bugs against other bugs in three projects | [`evidence/gh_fair.py`](evidence/gh_fair.py) | [`evidence/gh_fair_result.json`](evidence/gh_fair_result.json) |
| AI criterion suggestions | [`evidence/spike_ai/`](evidence/spike_ai/) | [`evidence/spike_ai/results.json`](evidence/spike_ai/results.json) |

Limits, plainly:

- **Atlassian due dates.** 73 of the 84 dated bugs are in Confluence, so the Confluence-only comparison is the fair one. 59 of the 84 were dated when raised, perhaps because a fix was already planned.
- **Mozilla.** The 2.8% re-weights other bugs to the same product and year mix. Accessibility bugs are found by keyword, so a few may be mislabelled.
- **VS Code.** One project, with no matched group of the same bugs without the label.

**AI suggestion accuracy.** We tested the suggestions on 83 real public GitHub bug reports (2018 to 2022) whose authors named exactly one WCAG criterion. Every criterion number, name and link was removed before the model saw the report, and the answer key was frozen and hashed before any call. Claude Haiku 5.5 on Forge LLM named the right criterion first 72.3% of the time (60 of 83), had it in the top three 81.9% of the time (68 of 83), and had the right level first 92.8% of the time. Because the date depends on the level and the journey, a near miss usually still gives the right date, and a person confirms every criterion anyway. The same test is one button in the app (**Health > Measure the suggestions again**). The 83 reports are quoted as their authors wrote them, from the projects linked in `evidence/spike_ai/ground_truth.json`. Thank you to those projects and reporters.

**Sample data.** The Larkspur Outfitters shop, its 12 bugs and the 5-row sample audit are constructed and labelled "sample". Each sample bug is modelled on a cited real public bug report.

**Screenshots.** [`evidence/screenshots-public/`](evidence/screenshots-public/) holds screenshots from our development site and a clean test site, cropped to the app, with the signer's display name covered. It also holds the transcript of an outside MCP client calling `conformance-status` on 20 Dec 2026 ([`14-mcp-client.txt`](evidence/screenshots-public/14-mcp-client.txt)), made with [`scripts/mcp-client.mjs`](scripts/mcp-client.mjs).

## Repository layout

| Path | What is there |
|---|---|
| `app/manifest.yml` | Every Forge module, scope and function |
| `app/src/domain/` | Pure rules: policy, dates, statement lock, daily check, CSV, AI budget |
| `app/src/platform/` | The Jira client (four write routes only), storage and the budgeted Forge LLM call |
| `app/src/services/` | Use cases: clock, statement, sample, API keys, accuracy run, personal data |
| `app/src/handlers/` | Forge entry points: resolvers, triggers, queue, Rovo actions, web triggers |
| `app/src/frontend/` | UI Kit issue panel and project page |
| `app/test/` | `node:test` suites |
| `skills/conformance-clock/SKILL.md` | An open skill file that teaches any MCP client to use the two tools well |
| `site/` | The public site, served by GitHub Pages |
| `data/`, `evidence/` | The research scripts and results above |

## License

MIT, see [LICENSE](LICENSE).
