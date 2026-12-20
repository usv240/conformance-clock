---
name: conformance-clock
description: Answer "is this journey clear to ship?" and "why is this accessibility bug due then?" from Jira, using the Conformance Clock MCP tools on the Atlassian Rovo MCP server. Use when someone asks about open accessibility (WCAG) failures, fix-by dates, overdue accessibility bugs, or whether a team's accessibility statement still matches Jira.
---

# Conformance Clock

Conformance Clock is a Jira app built on Atlassian Forge. It gives every person-confirmed accessibility bug a fix-by date from its WCAG level and user journey, and keeps the team's public accessibility statement in step with Jira. Its two tools are served by the Atlassian Rovo MCP server, so any MCP client that can reach that server can use them.

## Setup

1. A Jira admin installs Conformance Clock on the site and turns on external MCP access for the app.
2. Add the app's server to your MCP client: `https://mcp.atlassian.com/forge/862bc5fb-53f8-428d-9796-b31a5c0abf02`. Sign in with your Atlassian account.
3. The two tools below appear in your client. Work items are searched and read as you, so you only see what Jira already lets you see.

## Tools

### `conformance-status`

Lists the open, person-confirmed accessibility failures for a project, optionally for one user journey.

Inputs, both optional:

- `project`: a Jira project key such as `CLOCK`. Leave it empty to use the project the person has open, or the first project that uses the app. When the app had to pick, the answer carries a `projectNote` saying which project it chose.
- `journey`: a journey key from the team's policy, such as `checkout`, `sign-in` or `search`. Leave it empty for all journeys.

Main fields in the answer:

| Field | Meaning |
|---|---|
| `openConfirmedFailures` | Open bugs a person confirmed as WCAG failures |
| `overdue`, `dueWithin7Days` | How many are past or near their fix-by date |
| `notAssessed` | Accessibility bugs nobody has assessed yet |
| `fullyConformantPossible` | Whether the statement may say "fully conformant" today |
| `failures[]` | One row per failure: `key`, `summary`, `criterion`, `criterionName`, `level`, `journey`, `fixBy`, `daysLeft` |
| `statement` | The published statement version, and `needsReview` with `reasons` when Jira has moved on since |

### `explain-fix-by`

Explains why one bug has its fix-by date.

Input, required: `issueKey`, such as `CLOCK-12`.

The answer has `fixBy` and an `explanation` built from the confirmed criterion, its level, the journey, the policy's days and any extension. A bug nobody has confirmed yet has no date, and the explanation says so.

## How to answer well

- **Lead with the fact the person asked for.** For "is checkout clear to ship?", call `conformance-status` with `journey: "checkout"` and answer in one line first: how many open confirmed failures, how many overdue. Then list them, soonest date first, with issue key, criterion and fix-by date.
- **Say plainly when the answer is good news.** Zero open confirmed failures in a journey is a clear answer; say it in those words.
- **Mention bugs not assessed yet.** A journey can have zero confirmed failures and still have bugs nobody has looked at. `notAssessed` above zero means "fully conformant" stays locked, and the person should know why.
- **Explain dates with the tool, not from memory.** When someone asks why a date is what it is, or whether it is fair, call `explain-fix-by` and quote its explanation. Dates come from the team's written policy.
- **Report, do not decide.** The tools return facts. Do not block a release, change a priority or promise a date on the team's behalf; offer the facts and let the person decide.
- **Statement drift.** When `statement.needsReview` is true, list the `reasons`. A person on the team re-signs the changed rows and publishes a new version in Jira.

## Example prompts

- "Is checkout clear to ship in CLOCK?"
- "Which accessibility bugs are overdue, and which criterion does each one fail?"
- "Why is CLOCK-15 due on 12 Dec?"
- "Can we still say fully conformant on our accessibility statement?"
- "Give me a stand-up line on accessibility for project CLOCK."

## Example exchange

From the app's sample project, which holds constructed bugs.

> **Person:** Is checkout clear to ship in CLOCK?
>
> **Agent** (after `conformance-status` with `project: "CLOCK"`, `journey: "checkout"`): Checkout has 2 open confirmed accessibility failures, 1 of them overdue. CLOCK-15 fails 3.3.2 Labels or Instructions (Level A) and was due 12 Dec 2026. CLOCK-3 fails 1.3.1 Info and Relationships (Level A), due 22 Dec 2026. 3 more accessibility bugs in the project have not been assessed yet, so the statement cannot say "fully conformant" today.

## Good to know

- Only bugs a person confirmed count as failures. AI suggestions in the app never count until a person confirms them.
- The tools are read-only. Conformance Clock changes Jira in only four ways, all inside Jira: its own read-only fix-by field, its own issue property, reminder comments, and bugs a person imports from an audit.
- More: the Conformance Clock README and TESTING guide in the same repository.
