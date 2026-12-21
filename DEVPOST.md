# Conformance Clock

**Every accessibility bug gets a fix-by date, and your public statement always matches what Jira proves.**

- **Who it's for:** the accessibility lead or product owner who signs the accessibility statement for an online shop, a bank or a public-sector site, and the Jira team that fixes the bugs behind it.
- **Category:** Apps for Software Teams.
- **Bonus prizes:** Best Marketplace published app (main), Best app with Atlassian MCP, and Best Agents - Rovo/Assignable agents.
  - **Best Marketplace published app:** submitted for listing on 20 Dec 2026, review ticket https://ecosystem.atlassian.net/browse/ECOHELP-200541. The listed copy (app id ending d176d) runs the same source and the same 88 tests as the judges' app (ending abf02), with the same Rovo agent and MCP tools, and with AI switched off so a public listing never spends on AI.
  - **Best app with Atlassian MCP:** a `rovo:mcp` module in `app/manifest.yml` serves both actions as MCP tools, with an open skill file at `skills/conformance-clock/SKILL.md`.
  - **Best Agents:** a `rovo:agent` and two reusable `action` modules (Conformance status, Explain fix-by date) in `app/manifest.yml`.
- **Built with:** Atlassian Forge for Jira Cloud (UI Kit, Forge storage, Forge LLM), with a Rovo agent and MCP tools.

## The problem

Since 28 June 2025 the European Accessibility Act has covered online shops, consumer banking, transport and e-books sold in the EU, and EU public bodies must publish an accessibility statement and keep it up to date. Those statements are written once, far from the backlog, so one can say "fully conformant" while a checkout bug that fails WCAG (the international accessibility standard) at Level A, its most basic level, sits open in Jira.
About half of accessibility bugs already get high priority; what they lack is a date someone owns. On Atlassian's own public Jira, Confluence accessibility bugs with a due date are 6.8% still open, against 67.9% without one.
Conformance Clock gives every accessibility bug a fix-by date and locks the public statement to what Jira shows.

What is new: the public statement is checked against the live backlog in server code. We found no Jira app that refuses a "fully conformant" claim while a confirmed failure or an unassessed bug is open, or that ties each statement row to a named signature that clears when the wording changes.

Checklists on stories and workflow gates work before a failure exists. Report builders work after an audit is written up. Conformance Clock covers the stretch in between, where the risk sits: from the day a person confirms a failure to the day it is fixed.

## Try this

1. Install the app and create a Scrum space with "sample" in its name (Conformance Clock only loads sample data into such a space). In it, press **+** at the end of the tab bar, add **Conformance Clock** under **Apps**, then open **Import > Load 12 sample bugs**.
2. Open **Statement** and try **Fully conformant**. It is disabled, and the lock counts the 12 bugs nobody has assessed yet and lists the first five.
3. Open the bug "Checkout: card expiry month and year are announced as two unlabeled text boxes", open the **Conformance Clock** panel from the apps button beside the title, pick **1.3.1** and **Checkout**, and confirm. The fix-by date appears: 14 days from the day the sample audit found it, which was 20 days ago, so it is already overdue.
4. Back on **Statement**, that bug is now a row that needs a named person's sign-off before anything can be published.
5. Open **Health > Run the check now**. The bug gets a comment saying its date has passed. Its priority is untouched.

The full path, with install and removal steps, is in TESTING.md.

## What it does

1. **A person confirms the WCAG criterion** in the issue panel, which shows each criterion's W3C text and level. Optional AI suggestions (off by default) offer up to three.
2. **Code sets the date** from a policy of days by level and journey (14 days for Level A on checkout or sign-in by default), counted from the day the team first knew: the day an audit found the problem, or the day the bug was raised. It writes the date to a read-only field, "Clock: fix by", that JQL and boards can use. The app uses its own field and leaves Jira's Due date alone, because teams already use Due date for sprint and release planning, and a date nobody can quietly edit is the point. The model never sets a date.
3. **A daily check watches the clock.** It comments at 7 days left, on the day it is due and when the date passes. Priority, assignee, status and resolution stay with the team.
4. **The statement is locked to the backlog.** "Fully conformant" unlocks once every confirmed Level A and AA failure is fixed and every bug on the clock is assessed. With no bugs at all, it publishes once the statement says who assessed the site, how and when. The lock is in server code, when saving and when publishing. Every row needs a named sign-off, publishing freezes a version, and a bug change marks the published version "needs review".
5. **Agents and pipelines can ask.** A Rovo agent, the same actions as MCP tools, and a developer API with hashed keys answer "is checkout clear to ship?" with facts. They inform a release, and the team decides.
6. **Bring your own data** by pasting an audit as CSV. A `found_on` column starts each clock on the day the audit found the problem, not the day of import. A team taking on an old backlog can start clocks at confirmation instead, and the daily check posts at most 20 reminders per run.

**On your own site.** Press **Show as Markdown** on Statement and paste the published text into your accessibility page, or link to the public page, which always shows the latest published version with each known issue and its fix-by date.

## Evidence

Every figure below was computed by us from public trackers. The scripts and their result files are in the public repository's `data/` and `evidence/` folders; `data/due_date_counts.py` prints every Atlassian figure in the first row. The raw pulls hold other people's bug text, so the repository carries a slim copy (keys and dates only) and the scripts that fetch the rest.

**Why now.** The European Accessibility Act ([Directive (EU) 2019/882](https://eur-lex.europa.eu/eli/dir/2019/882/oj)) has applied since 28 June 2025 to e-commerce, consumer banking, e-books, transport and communications services. EU public bodies must already publish an accessibility statement and keep it up to date ([Directive (EU) 2016/2102](https://eur-lex.europa.eu/eli/dir/2016/2102/oj)).

| Source | What we found | Method and limits |
|---|---|---|
| Atlassian's public Jira (jira.atlassian.com) | Confluence accessibility bugs with a due date: 6.8% still open (5 of 73). Without one: 67.9% (38 of 56). Across all products: 7.1% (6 of 84) against 38.2% (184 of 482 created from 2024). | 567 accessibility bugs created 22 Dec 2023 to 4 Dec 2026. 73 of the 84 dated bugs are in Confluence, so the Confluence-only comparison is the fair one. In the same year, 2026, across all products: 5 of 49 dated still open, against 78 of 158 undated. 62 of the undated bugs have no accessibility word in their text; without them, 37.1% are still open (156 of 420). An association, not proof: 59 of the 84 were dated when raised, perhaps because a fix was already planned. |
| Atlassian's public Jira | Accessibility bugs are High or Highest 47.5% of the time (155 of 326), yet 30.1% are still open against 19.4% of other bugs. | A separate pull of 360 accessibility bugs from 2020 to 2025, 326 with a matched comparison; other bugs matched by product and year. This is why the app never touches priority. |
| Mozilla Bugzilla | Serious (S1 or S2) accessibility bugs: 17.3% still open (29 of 168) against 2.8% of other S1 or S2 bugs. Median 24.5 days to fix, against 10 in a random sample of other S1 or S2 bugs (n = 646). | From 2020. The 2.8% re-weights other bugs to the same product and year mix; the 10 days is not re-weighted. Accessibility bugs found by keyword, so a few may be mislabelled. |
| VS Code on GitHub | 72 bugs carry the `accessibility-sla` label (since 14 Oct 2021). 70 of them have closed, a median 11 days after the label, and 51 of 72 (71%) closed within 30 days. | One project, with no matched group of the same bugs without the label. It shows a team-owned deadline working, not proof that it causes the speed-up. |

### Measured results

| What we measured | Result | Method and limits |
|---|---|---|
| AI criterion suggestions, Claude Haiku 5.5 (shipped default) | Right criterion first 72.3% (60 of 83); in the top three 81.9% (68 of 83); right level (A or AA) first 92.8% | 83 real public GitHub bug reports, 2018 to 2022, whose authors named exactly one WCAG criterion. Every criterion number, name and link was removed before the model saw the report. The answer key was frozen and hashed before any call. Run on Forge LLM on 8 Dec 2026. One run; the 95% interval for top-three is about 72% to 89%. |
| Same test, rerun inside the shipped app | First 73.5% (61 of 83); top three 85.5% (71 of 83); level 90.4%; 3 reports got no usable answer | One button on the Health tab, on the deployed build, 18 Dec 2026, $0.15. The top-three interval is about 76% to 92%, which overlaps the first run, so we read it as a repeat, not an improvement. |
| Same test, Claude Sonnet 5.5 | First 75.9% (63 of 83); top three 83.1% (69 of 83); level 94.0% | Same set and scoring. Sonnet costs 4 times as much per token, so Haiku is the default. |
| Date rule, end to end on a live site | 3 of 3 confirmed bugs got the expected date (22 Dec 2026, 22 Dec 2026, 6 Feb 2027) | Development site, project CLOCK, on three sample bugs raised 8 Dec 2026, confirmed in the panel; dates read back from the field and found by JQL (`evidence/E2E-DATES.md`). |
| Statement lock, live | "Fully conformant" refused with 3 open confirmed failures; publish refused until all 3 rows were signed | Checked in the UI. The lock is also enforced when saving and when publishing, and unit tests cover both. |
| MCP tools, from an outside client | `conformance-status` answered from a terminal outside Atlassian with the same open failure and date the app shows | 20 Dec 2026, clean test site, production 3.10.0, `scripts/mcp-client.mjs` (official MCP TypeScript SDK); the printed output is in `evidence/screenshots-public/14-mcp-client.txt` and the full answer in `14-mcp-client-full.json` |
| Rovo agent, live | Answered that CLOCK stays partially conformant for now (3 open confirmed failures, 11 not yet assessed) and that checkout has an open failure to fix before it ships | Rovo chat on our development site, project CLOCK, using the app's Conformance status action, which searches and reads work items as the person asking. |

The most common miss is 1.3.1 against 4.1.2, which human auditors also argue about. The date depends only on the level and the journey, and the level is right far more often than the exact criterion, so a near miss usually still gives the right date. A person confirms every criterion anyway.

The same test is built into the app as one button (Health > Measure the suggestions again), scored by code that reproduces our original Python scores exactly.

## How we built it on Forge and Rovo

- **UI Kit**: an issue panel, and a project page with 7 tabs. Every section and setting has an "i" that says what it does.
- **`jira:customField`** (read-only date) for "Clock: fix by", and **`jira:entityProperty`** indexing the criterion, level, journey and state for JQL.
- **Triggers:** issue created (optional suggestions), issue updated (re-checks the published statement), and two **scheduled triggers**: the daily check, and a weekly personal data report. The app stores account IDs only, reports them to Atlassian, and replaces a closed account's ID with a marker in every stored record; a signed row stays signed.
- **Async events** (`@forge/events` queue): recomputes dates after a large policy change, and runs the accuracy test in batches.
- **Forge LLM** (Claude Haiku 5.5): criterion suggestions and a "second opinion" that argues between the top two candidates. Every call passes one budget check: off by default, and capped at $1.00 per site per day, in code.
- **Rovo:** a `rovo:agent` with two `action` modules (Conformance status, Explain fix-by date), served again as MCP tools by `rovo:mcp`. An open skill file, `skills/conformance-clock/SKILL.md`, teaches any third-party agent (Claude, Cursor and others) to use the two tools well.
- **Web triggers:** the public statement page, and a developer API with SHA-256-hashed keys and 60 calls a minute per key.
- **Forge KVS** for the policy, statement versions, sign-offs, keys and the audit log.

**Safety is tested, not promised:**

- The guarded Jira client has exactly four write routes: the app's field, its issue property, comments, and creating an issue (for import and the sample).
- A test fails the build if any other file calls Jira, if a read-only handler (Rovo, MCP, triggers, web) imports a statement-changing service, or if a resolver or action searches or reads work items as the app instead of as the person asking. A few lookups that reveal no work item content (display names, the space's work types, the app's own field and property) are made as the app.
- Another test fails the build on emoji, on em dashes, or on blaming words in customer copy.
- The public statement page is checked by axe-core on every test run (no violations), and its text colours are measured against the 4.5:1 contrast rule in both the light and the dark scheme. That is an automated check, not a manual audit.
- Anything a click can trigger that posts comments, spends the AI budget or changes a site-wide setting checks the person's permission first, and a test fails the build if that check is removed.
- The spending meter records every AI call, including calls that finish together, and checks each one against the $1.00 cap before it is made. Tests cover both. Known limit: calls running in separate functions at the same moment can each pass the cap by at most one call's cost.
- The personal data report has a test that reads the app's own source and fails the build if an account ID is ever stored under a field the erasure does not know about.
- 88 tests in all. A review of the newest code by a separate AI reviewer found nine defects; each was fixed with a test that fails without the fix.

**Public by design:** an accessibility statement is meant to be read by anyone, so the published statement and the developer API are served from Forge web triggers. Everything stays on Atlassian's platform.

## What we ran live

The app is deployed to production for the judges' install link. **Live**, on our development site and on a clean install of production 3.10.0:
- the panel, the date field and JQL;
- the policy;
- the statement lock, sign-off, versions and public page;
- the daily check (on 18 Dec a run by hand checked 19 bugs and posted one overdue reminder, on a bug the sample audit found 20 days earlier; a second run posted nothing new);
- the Rovo agent;
- the MCP tools from an outside client (20 Dec, clean test site, production 3.10.0): with the tools switched on in Atlassian Administration, a terminal script using the official MCP TypeScript SDK (`scripts/mcp-client.mjs`) signed in through Atlassian's consent screen, listed `conformance-status` and `explain-fix-by`, and answered checkout in project LWSS: 1 open confirmed failure (LWSS-1, 1.3.1, fix by 14 Dec 2026, 6 days overdue), 11 not assessed, fully conformant not possible;
- the developer API (key checks and the in-app live call);
- the CSV import (preview, then 5 bugs created with their audit dates) and the sample seeding;
- the AI spending cap and its display;
- the in-app accuracy rerun (run once, 83 Forge LLM calls);
- the panel's "Suggest criteria" button (19 Dec, on a sample payment bug: 1.4.1 Use of Color, 3.3.1 Error Identification and 4.1.3 Status Messages, each with the sentence of the report behind it; $0.00135, 1.7 seconds);
- the second opinion on the same bug (19 Dec): a case for 1.4.1, a case for 3.3.1, and a neutral summary naming the fact in the report that would settle it; three calls, $0.0019.

## Alternatives

| | Fix-by date from WCAG level and journey | Statement locked to open bugs | Row sign-off and versions | Agent or MCP answer |
|---|---|---|---|---|
| Conformance Clock | Yes | Yes | Yes | Yes |
| [Jira Automation](https://www.atlassian.com/software/jira/features/automation) (built in) | A due date from a label or rule, not from a confirmed criterion and journey | No | No | No |
| Story checklists and workflow gates (a kind of app, not one product) | No. They act before a failure exists | Not in the ones we saw | Not in the ones we saw | Some |

Remediator captures WCAG and Section 508 criteria on Jira issues and generates a VPAT report from them. The two fit together: one records the criteria, the other puts a date and a public promise on each failure.

Checklist and gate apps attach WCAG criteria to a story and hold a transition until the checks are ticked. That is prevention, and it pairs well with this app. It does not cover the bug that ships anyway: once a failure is confirmed, somebody still has to own a date, and the public statement still has to match the backlog. That stretch is what Conformance Clock is for.

## Challenges and lessons

- **AI output that finishes.** Our first run cut answers off mid-JSON; short quotes and an 800-token cap fixed it.
- **Long backlogs.** A policy change can move hundreds of dates, so changes above 25 issues go to a Forge queue.
- **A like-for-like headline.** Most dated bugs sit in one product, Confluence, so we lead with the comparison inside that product.
- **Workflows without resolutions.** Some Jira workflows reach Done and never set a resolution. A fixed bug then looked open forever, so a Done status now counts when no resolution is set, and Won't Fix still does not.

## Screenshots

From our development site and the constructed Larkspur Outfitters sample project. The public repository carries them in `evidence/screenshots-public/`, cropped to the app.

1. `1-overview-finding.jpg`: the Overview leads with one finding: "Fully conformant is locked by 1 open confirmed failure and 11 bugs not assessed yet" (production, on a clean test site), then four figures (overdue, due within 7 days, due later, not assessed yet), the most urgent bug and its fix-by date, and one click to the clock.
2. `2-clock.jpg`: every in-scope bug by fix-by date, with level, journey and days left. The first one is 6 days overdue.
3. `3-statement-lock.jpg`: "Fully conformant" is disabled for two reasons, each listed with links: three open failures with their criteria and dates, and the bugs nobody has assessed yet.
4. `4-statement-rows-signed.jpg`: each statement row signed by a named person; publishing waits for every signature.
5. `5-policy.jpg`: the policy table of days by level and journey, editable by a project admin.
6. `6-import-preview.jpg`: the sample audit CSV previewed before anything is created.
7. `7-developer-live-call.jpg`: the developer API's status check run live from inside Jira.
8. `8-health-measured-run.jpg`: Health shows the AI spend against the $1.00 cap, the 18 Dec accuracy rerun (61 and 71 of 83, $0.1524) and the weekly personal data report.
9. `9-rovo-agent.jpg`: the Conformance Clock Rovo agent answering "Can project CLOCK claim fully conformant, and is checkout clear to ship?".
10. `10-issue-panel.jpg`: the issue panel on a confirmed checkout bug: criterion text, fix-by date, the policy reason, and the reminder comment from the daily check. Priority is the site's own default; the app never sets it.
11. `11-public-statement.jpg`: the published statement on its public page, with each known issue and its fix-by date.
12. `12-statement-versions.jpg`: published versions and the public link.
13. `13-second-opinion-live.png`: the live second opinion on a sample payment bug (19 Dec): a case for 1.4.1, a case for 3.3.1 and a neutral summary, $0.0019.
14. `14-mcp-client.png`: an outside MCP client calling `conformance-status` on production 3.10.0 on the clean test site (20 Dec), rendered from the terminal output saved in `14-mcp-client.txt`; the full answer is in `14-mcp-client-full.json`.

The public sample statement (version 1) was frozen on 8 Dec with the fix-by dates planned then. During judging some of those dates are past, and the app shows those bugs as overdue: the gap between a published promise and Jira is what Conformance Clock exists to show.

## Links

- Install (production 3.11.0): https://developer.atlassian.com/console/install/862bc5fb-53f8-428d-9796-b31a5c0abf02?signature=AYABeFOp4zax0iHHr7agxdjtN%2BYAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBCiWV%2BxYaMJq%2BfDsKSBAGbAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJwMzeG8ssUc7uxwaQIBEIA7HS7p3Dfc%2FFYi%2F5AxerHnEmTJD15h0YxhyeheF4iLZL0FUMVeTqSQdLFeIjRot%2BKvqw0RrQM4wtuw75kAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHOklCKaj%2FfnqhnnYDHUihDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM1ReVfS3BGymHtzpSAgEQgDuuCebp2gSsZkJQjoETuqcaiAsR9CUwDgg1dJy1Uht8wECfuu%2BXlf%2BTQnglClnRVrgMPJfrVYgLGLU4QQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAc9gEOj7vLBQmdZR9YXnSQcAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzv4rbFxROkNjLNjV0CARCAO0NRHaWBB%2FsCRL70dWe0FOXkRCBVykmzB7w6li%2FRAlG8JG6NpqpM%2BqnsH9KVNAYSN%2B4XsnoA%2BatyUX1xAgAAAAAMAAAQAAAAAAAAAAAAAAAAAC5khkGWYK66x7r%2BLcZjHYD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIuN%2BN%2BLvoELKsgP%2BcDNhIx0ZIBJgZzKijXXnmLGsR9TwWr9STcxHf44H%2F2NWoGRJuPXPQG%2BiZz8lApj99bVhOGvsM%3D&product=jira
- Marketplace review ticket (submitted 20 Dec 2026): https://ecosystem.atlassian.net/browse/ECOHELP-200541
- Testing guide: https://github.com/usv240/conformance-clock/blob/main/TESTING.md
- Source and the open SKILL.md: https://github.com/usv240/conformance-clock
- Site: https://usv240.github.io/conformance-clock/
- Video: added here once uploaded
