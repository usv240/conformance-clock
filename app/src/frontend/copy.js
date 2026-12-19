/*
 * Words shown in the app, kept in one place so the safety test can check them and so the
 * info tips stay consistent between the issue panel and the project page.
 * House rules: plain sentences, no emojis, no em dashes, figures always with their sample size.
 */

export const INFO = {
  criterion:
    'The WCAG 2.2 success criterion this bug fails, picked by a person (AI suggestions are optional). Its level (A, AA or AAA) sets the length of the clock.',
  suggestions:
    'Forge LLM suggests up to three criteria, each with a quote from the report, and your choice is final. On 83 real public bug reports the right one was in the top three 81.9% of the time with Claude Haiku 5.5 (95% interval about 72% to 89%).',
  journey:
    'The part of the product the bug is in; critical journeys such as sign-in and checkout get shorter clocks. It comes from a journey-<key> label, a configured label or component, or your pick here.',
  fixBy:
    'Code sets this date, never the model: the day the clock starts plus the policy days for the level and journey. It is written to the read-only "Clock: fix by" field so JQL and boards can use it.',
  clockStart:
    'Raised means the day the team first knew: the day an imported audit found the problem, or the day the bug was created. Choose confirmed when you take on an old backlog, so bugs do not start out overdue.',
  extension:
    'Move the date out by 1 to 90 days. A reason is required and kept in the audit log; the issue shows that the date was extended.',
  notFailure:
    'Use this when the issue is real but not a WCAG failure, for example a usability improvement. It leaves the clock and the statement.',
  secondOpinion:
    'Two short AI arguments, one for each of the top two suggestions, then a neutral summary, from three small calls. A complete opinion is kept for the day at no extra cost; if part of it did not come back, asking again makes a fresh attempt.',
  priority: 'Conformance Clock never changes priority, assignee, status or resolution. It sets one date and posts reminders.',
  statementRow:
    'Each open failure becomes one row in the accessibility statement. A project admin edits the wording and signs it; editing a signed row removes the signature.',
  fully:
    'You can only say "fully conformant" when Jira has no open, confirmed failure at your target level and every bug on the clock has been assessed. The lock lists the issues that block it.',
  publish:
    'Publishing freezes this version with a SHA-256 fingerprint. The public page shows only published versions, never the draft.',
  stale:
    'The daily check compares the published statement with Jira. It flags new failures, fixed ones the statement still lists, and dates that have passed.',
  policy:
    'Days per level and journey tier, the journeys, and which issues are in scope. Saving shows every date that will change first, then applies them.',
  scope: 'A JQL clause: issues in this project that match it are on the clock. The default is the accessibility or a11y label.',
  target: 'The WCAG level you claim to meet. AA is what most laws ask for (EN 301 549, the ADA Title II rule, the European Accessibility Act).',
  import:
    'Each valid row of an external audit CSV becomes a Jira bug with the accessibility label. The criterion the auditor named goes into the description for a person to confirm, and a found_on date starts the clock on the day the audit found it.',
  sample:
    'Twelve constructed bugs for the made-up Larkspur Outfitters web shop, each modelled on a real public bug report. They load only into a project whose name contains "sample".',
  apiKeys:
    'Keys for the developer API, each limited to 60 calls a minute. Only a SHA-256 hash is stored, so a key is shown once.',
  liveCall:
    'Runs the same status check the API, the Rovo action and the MCP tool return, against live Jira data.',
  sweep:
    'Once a day the app checks every in-scope issue, comments once when a fix-by date is 7 days away, due, or passed, and checks the published statement.',
  aiSpend:
    'AI is off until a Jira admin turns it on for the site. Spending is capped at $1.00 a day for the whole site; calls stop at the cap.',
  accuracyRun:
    'A project admin starts it; each report is one Forge LLM call through the same $1.00 daily cap, and the run stops if the cap is reached. The answer key is hashed, and the result is shown as measured, never rounded up.',
  evidence:
    'Each figure links to its public source and the script that counted it, in the evidence folder of the app repository. Associations, not proof that a date causes a fix.',
  overdue: 'Open confirmed failures whose fix-by date has passed. The daily check posts one reminder comment on each.',
  dueSoon: 'Open confirmed failures due in the next 7 days, counting today.',
  dueLater: 'Open confirmed failures due more than 7 days from today. With the two figures before it, this adds up to the open confirmed failures above.',
  notAssessed: 'Bugs on the clock that nobody has assessed yet. Each could be a failure, so they keep fully conformant locked until a person confirms a criterion or marks them not a WCAG failure.',
  audit: 'Every confirmation, extension, signature, publish and policy change, with who did it and when.',
  privacy:
    'The app keeps Atlassian account IDs, never names or emails, to record who signed, confirmed or changed something. Once a week it reports those IDs to Atlassian and replaces the ID of any closed account with a marker; a sign-off from that account stays valid.',
  measured:
    'Measured on day 1 with a frozen, hashed answer key built before any model call. Limits: one author label per report, mostly open-source projects, and 83 reports.',
};

export const MODULES = [
  ['Issue panel', 'jira:issuePanel', 'Assess a bug, confirm the criterion, see the fix-by date.'],
  ['Project page', 'jira:projectPage', 'Clock, statement, policy, import, API and health.'],
  ['Custom field', 'jira:customField', 'Read-only "Clock: fix by" date for JQL, boards and filters.'],
  ['Entity property', 'jira:entityProperty', 'Clock data on each issue, searchable in JQL.'],
  ['Forge LLM', 'llm', 'Criterion suggestions and the second opinion, with a daily cap.'],
  ['Rovo action and MCP', 'action, rovo:agent, rovo:mcp', 'Agents ask "is checkout clear to ship?" and get facts back.'],
  ['Triggers', 'trigger, scheduledTrigger', 'Suggest on create (optional), re-check the statement when a bug changes, and the daily check.'],
  ['Queue', '@forge/events', 'Background jobs: date recompute for large backlogs and the measured suggestion run.'],
  ['Web triggers', 'webtrigger', 'The public statement page and the developer API.'],
  ['Storage', '@forge/kvs', 'Policy, statement versions, API key hashes and the audit log.'],
];
