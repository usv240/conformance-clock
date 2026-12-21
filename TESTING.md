# Testing Conformance Clock

Install link: [Install Conformance Clock on your Jira site](https://developer.atlassian.com/console/install/862bc5fb-53f8-428d-9796-b31a5c0abf02?signature=AYABeFOp4zax0iHHr7agxdjtN%2BYAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBCiWV%2BxYaMJq%2BfDsKSBAGbAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJwMzeG8ssUc7uxwaQIBEIA7HS7p3Dfc%2FFYi%2F5AxerHnEmTJD15h0YxhyeheF4iLZL0FUMVeTqSQdLFeIjRot%2BKvqw0RrQM4wtuw75kAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgHOklCKaj%2FfnqhnnYDHUihDAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQM1ReVfS3BGymHtzpSAgEQgDuuCebp2gSsZkJQjoETuqcaiAsR9CUwDgg1dJy1Uht8wECfuu%2BXlf%2BTQnglClnRVrgMPJfrVYgLGLU4QQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAc9gEOj7vLBQmdZR9YXnSQcAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzv4rbFxROkNjLNjV0CARCAO0NRHaWBB%2FsCRL70dWe0FOXkRCBVykmzB7w6li%2FRAlG8JG6NpqpM%2BqnsH9KVNAYSN%2B4XsnoA%2BatyUX1xAgAAAAAMAAAQAAAAAAAAAAAAAAAAAC5khkGWYK66x7r%2BLcZjHYD%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIuN%2BN%2BLvoELKsgP%2BcDNhIx0ZIBJgZzKijXXnmLGsR9TwWr9STcxHf44H%2F2NWoGRJuPXPQG%2BiZz8lApj99bVhOGvsM%3D&product=jira) (production, version 3.12.0, 21 Dec 2026)

The app runs in Jira Cloud only. You need a site where you are a Jira admin. Nothing here costs money unless you turn AI suggestions on, and even then spending is capped at $1.00 per site per day (see [AI suggestions and cost](#ai-suggestions-and-cost)).

## The 5-minute path

1. **Install** the app from the install link above, choosing your Jira site.
2. **Create a sample space.** In Jira choose **Create space**, pick the Scrum software template (it comes with a Bug work type), and give the space a name that contains "sample", for example "Larkspur web shop (sample)". The Scrum template is part of Jira; on a site that has only Jira Service Management, Jira first asks to add Jira to the site. The app loads sample data only into a space with "sample" in its name, so a real backlog is never touched.
3. **Load the sample bugs.** In the space's tab bar, open the **Conformance Clock** tab. On a new space it is not in the bar yet: press **+** at the end of the tab bar, choose **Conformance Clock** under **Apps**, then **Add to navigation**. Go to its **Import** tab and choose **Load 12 sample bugs**. Twelve constructed bugs appear, all labelled `accessibility` and `sample`. Jira takes a few seconds to index new work items, so if the Overview or Statement still shows 0 bugs, reload the page.
4. **Try "Fully conformant".** Open the **Statement** tab and try to choose **Fully conformant**. It is disabled, and the warning counts the 12 bugs and lists the first five (the rest are on the Clock tab): they are on the clock but nobody has assessed them yet, and any of them could be a failure.
5. **Confirm one bug.** Open the first checkout bug ("Checkout: card expiry month and year are announced as two unlabeled text boxes"). On a new issue the panel is not open yet: press the apps button beside the issue title and choose **Conformance Clock**. Then:
   - pick **1.3.1 Info and Relationships**;
   - pick the **Checkout** journey;
   - choose **Confirm 1.3.1**.

   Before you confirm, the panel previews the date and says where the count starts. This sample bug says an audit found it 20 days ago, and Level A on a critical journey gets 14 days, so once confirmed it is already overdue: the panel shows "Fix by" with an "Overdue 6 days" marker, and the reason ends "counted from" that date "(the day the audit found it)". The read-only field "Clock: fix by" holds the same date, and this JQL finds it: `"Clock: fix by" <= now()`. If your space's issue layout does not show the field under **Details**, the panel and the JQL still do.
6. **See the lock again.** Back on the **Statement** tab, "Fully conformant" is still disabled, now for two reasons: the bug you confirmed is an open failure, and 11 bugs are still not assessed. The new statement row says "Needs sign-off", and **Publish** stays disabled until you sign it.
7. **Watch the clock tick.** Open **Health** and choose **Run the check now** (the same check runs by itself once a day). Reopen the bug: Conformance Clock has commented that it passed its fix-by date. Priority, assignee and status are unchanged. On the **Clock** tab the bug is at the top, marked overdue.

That is the core of the app: a person confirms the criterion, code sets the date, and the statement always matches what Jira proves.

## Install

1. Open the install link and pick your site. Jira asks you to approve five scopes (explained below).
2. No setup is needed after install. AI suggestions are off, and the default policy applies to every space.
3. A space's bugs come onto the clock when they match the scope JQL, `labels in (accessibility, a11y)` by default. You can change it on the **Policy** tab.

### What the sample seeding creates

- **Load 12 sample bugs** creates 12 Bug work items in the current space, if the space's name contains "sample". It refuses in any other space.
- Each bug is constructed for a made-up shop, Larkspur Outfitters. Each is labelled `accessibility`, `sample`, `larkspur-sample` and `journey-<name>`, and its description cites the real public bug report it is modelled on.
- It runs once per space: a second click does not create duplicates.
- Only a space admin can load sample data, and each load is written to the audit log on the **Health** tab.
- The **Import** tab also offers a 5-row sample audit CSV (constructed, every summary starts with "[Sample audit]").

### How to remove it

1. Delete the sample space (Space settings > Delete space), which removes its work items.
2. Uninstall the app (Jira settings > Apps > Manage apps > Conformance Clock > Uninstall). This removes the "Clock: fix by" field and all of the app's stored data: policy, statements, sign-offs, API keys and the audit log. Atlassian holds that stored data for 28 days and then deletes it for good. Reminder comments and the app's `clock` property stay on any bug you keep, which is why step 1 deletes the sample space first.

### Why each scope

| Scope | Why the app needs it |
|---|---|
| `read:jira-work` | Read work items, spaces and the scope JQL, as the person using the app where there is one, to build the clock and the statement. |
| `write:jira-work` | Only four writes, and a test fails the build on any other: the app's own "Clock: fix by" field; the app's own `clock` issue property; reminder comments; and creating issues from the sample seed or a CSV import, as you, with only a summary, description, labels and issue type. It never changes priority, assignee, status or resolution. |
| `read:jira-user` | Show the display name of the person who signed each statement row. |
| `storage:app` | Keep the policy, statement versions, sign-offs, hashed API keys, the daily check result and the audit log in Forge storage. |
| `report:personal-data` | Once a week, tell Atlassian which account IDs the app holds, so that a closed account's ID can be replaced with a marker everywhere it is stored. The app stores account IDs only, never names or email addresses. |

## Step by step

### Confirm a bug and see its date

1. Open any sample bug and find the **Conformance Clock** panel. "Not assessed" means no one has confirmed a criterion yet.
2. Pick a criterion. Each choice shows the W3C text, the level and a link to "Understanding" on w3.org.
3. Pick the journey, then **Confirm**. The fix-by date comes from the policy, not from AI: 14 days for Level A on a critical journey (sign-in, checkout, payment, account), 30 for Level A elsewhere and for AA on a critical journey, 60 for AA elsewhere, and no date for AAA.
   - The count starts on the day the team first knew: the day an imported audit found the problem, or the day the bug was created. Two sample bugs carry an audit date (the card expiry bug, 20 days ago; the one-time code bug, 10 days ago), so one is overdue and one is due within a week if you confirm them on the day you load them. Their audit dates are set when the sample is loaded, so the counts grow each day after. A statement published with the overdue row promises a date that has already passed, and the Overview marks it "needs review" straight away; that is intended, and shows the check working.
   - A team taking on an old backlog can choose **Policy > The clock starts > When a person confirms the criterion**, so old bugs do not start out overdue. The daily check also posts at most 20 reminders per space per run.
4. **Extend date** asks for a number of days and a reason of at least 10 characters. Both appear in the panel and in the audit log.
5. **Reopen assessment** clears the confirmation and the date.
6. To mark a bug as not a failure, choose **Not a WCAG failure**, give a reason and save. It leaves the clock.

### The statement lock, signing and publishing

1. Open the **Statement** tab and fill in the header: organisation, what the statement covers, its address, and how people report a problem. Each field shows an example.
2. While any confirmed Level A or AA failure is open, or any bug on the clock has not been assessed, the "Fully conformant" option is disabled. A space with no accessibility bugs at all can choose it, but cannot publish it until "How conformance was assessed" says who assessed the site, how and when. The warning lists each reason with links: the open failures with their criteria and dates, and the bugs still to assess. The lock is also enforced in the server code when saving and when publishing (tested in `app/test/statement.test.js`), so it holds even if someone calls the resolver directly.
3. Each open confirmed failure becomes a row. Choose **Sign this row** on each one. Editing a signed row clears its signature.
4. When every row is signed, **Publish version N** becomes active. Publishing freezes a numbered version. Publishing an identical version is refused ("Nothing has changed since version N").
5. Choose **Open the public statement page**. It serves the latest published version as plain HTML, with no sign-in. **Show as Markdown** gives the same text to paste elsewhere.
6. Resolve one of the confirmed bugs in Jira (resolution Fixed or Done; in a workflow that sets no resolution, moving it to the Done status counts too). The update trigger re-checks the published version, and the **Overview** tab then shows "needs review" with the reason. The daily check does the same when a promised date passes after publishing; a row already overdue when you publish reads "that date has passed" on the public page and needs no new version. Won't Fix does not count as fixed.

### Import an audit

1. Open the **Import** tab and choose **Use the sample audit**. Five rows appear in the text box.
2. Choose **Preview**. It reads "5 rows read, 5 will be created", and lists each row's line, summary, criterion, journey, found-on date and any notes. Nothing is created yet.
3. Choose **Create 5 bugs** to create them in the current space, labelled `accessibility` and `imported-audit`. A criterion named in the audit goes into the description; a person still confirms it in the panel, and only then does the bug get a fix-by date. Only a space admin can import, and an import takes at most 100 rows.
4. Your own CSV needs a header row with `summary`. The optional columns are `description`, `criterion`, `page_or_component`, `journey` and `found_on` (the day the audit found the problem, written like 2026-11-28). The fix-by clock starts on `found_on`, because that is when the team first knew.

### Developer API: key and live call

Creating a key is a manual step for you; the app shows the key once.

1. Open the **Developer API** tab and choose **Run the status check**. This makes the same call the API serves, from inside Jira, and shows the JSON.
2. Enter a label and choose **Create key**. Copy the key now: only its SHA-256 hash is stored.
3. Call the API with the URL shown on the tab:

   ```bash
   curl -H "x-clock-key: <your key>" "<API URL>?path=status&journey=checkout"
   curl -H "x-clock-key: <your key>" "<API URL>?path=statement"
   ```

   `status` returns the open confirmed failures, the overdue count, the count due within 7 days and whether "fully conformant" is possible. A missing or revoked key gets a 401 response, and more than 60 calls a minute gets a 429.
4. **Revoke** the key on the same tab. The next call gets 401.

### Rovo agent

Rovo must be turned on for your site (an org admin does this in Atlassian Administration; most new sites have it on). If **Ask Rovo** is missing from the Jira top bar, Rovo is off.

1. Choose **Ask Rovo** in the Jira top bar, open the agent picker and choose **Conformance Clock**. No extra sign-in is needed.
2. Ask "Is checkout clear to ship in project CLOCK?" (use your space key). The agent calls the **Conformance status** action and answers with issue keys, WCAG criteria, fix-by dates and the overdue count.
3. Ask "Why is CLOCK-3 due on that date?" to use the **Explain fix-by date** action.

The agent is read-only. Confirming a bug, signing a row and publishing stay with a person in Jira.

### MCP

The same two actions are served as MCP tools through the app's `rovo:mcp` module, for coding agents to check before they ship a change.

1. A site admin turns on external MCP access for the app: in Atlassian Administration open **Apps**, **Sites**, your site, **Connected apps**, **Conformance Clock**, **View app details**. On the **Details** tab, under **Tools**, press **Enable tools** and confirm.
2. Add `https://mcp.atlassian.com/forge/862bc5fb-53f8-428d-9796-b31a5c0abf02` to any MCP client that takes a remote server, sign in when it asks, and choose your site. The tools `conformance-status` and `explain-fix-by` appear.

To try it from a terminal with our plain client:

1. In a new folder run `npm i @modelcontextprotocol/sdk` and copy `scripts/mcp-client.mjs` into it. It keeps its sign-in state beside itself.
2. From bash (Git Bash on Windows; in Windows PowerShell 5.1 the JSON argument loses its quotes), run `node mcp-client.mjs clock 862bc5fb-53f8-428d-9796-b31a5c0abf02 conformance-status '{"project":"KEY","journey":"checkout"}'` with your space key.
3. The first run writes a sign-in link to `auth-url-clock.txt`. Open it, accept, choose your site, and the run continues. Add `BRIEF=1` in front to shorten long answers.

We ran the tools from Rovo chat and, on 20 Dec 2026, from that terminal client outside Atlassian against production 3.10.0 on the clean test site: `conformance-status` gave the same open failure and fix-by date as the app (LWSS-1, WCAG 1.3.1, fix by 14 Dec 2026, 6 days overdue, 11 not assessed). The printed output is `evidence/screenshots-public/14-mcp-client.txt` and the full answer is `14-mcp-client-full.json` beside it. The open skill file [skills/conformance-clock/SKILL.md](skills/conformance-clock/SKILL.md) teaches any MCP client how to use them.

## AI suggestions and cost

- AI suggestions are **off by default**. The switch and its daily limit cover the whole site, so a Jira admin turns them on in **Health > AI suggestions and spending**. Asking for a suggestion needs permission to edit the issue.
- They use Forge LLM (Claude Haiku 5.5). Forge bills that use to the app's developer, not to your site.
- Spending is **capped at $1.00 per site per UTC day**, in code. Before every call, the app checks that the call's worst case fits under the cap, and refuses it if not. Each call is limited to 800 output tokens. **Health** shows the spend so far today.
- One suggestion costs about $0.002 (at most about $0.003 with the full 800 output tokens). The optional **Second opinion** (two short arguments for the top two criteria, then a summary) makes three short calls: measured at $0.0019 on 19 Dec 2026, and at most about $0.004.
- Code sets every date and level, and a person signs every statement row. AI suggests up to three criteria with a short quote from the report, and a person decides.
- **Measure the suggestions again** on the Health tab reruns the 83-report accuracy test (about $0.15; our 18 Dec run cost $0.1524). It is disabled while AI is off.

## Run the code checks

```bash
cd app
npm install
npm test        # 88 tests, including an axe-core check of the public statement page
npx forge lint  # no issues found (Forge CLI 16.2.0; the manifest includes the app.rovo field Atlassian requires from 5 Jan 2027)
```
