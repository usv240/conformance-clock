/*
 * Conformance Clock services: each function is one thing a person or a trigger does.
 * They read Jira and storage, call the pure rules in ../domain, and write only through
 * ../platform/jira.js. Resolvers, triggers, actions and web triggers all call these.
 */
import {
  searchIssues, getIssue, writeFixBy, writeClockProperty, readClockProperty, addComment,
  canEditIssue, canAdministerProject, canAdministerJira, getUsers, createIssue, getProject,
} from '../platform/jira.js';
import { keys, get, set, list, getPolicy, rememberProject, audit, getBudget } from '../platform/store.js';
import { budgetedChat, spentToday } from '../platform/llm.js';
import { Queue } from '@forge/events';
import { log } from '../platform/log.js';
import { WCAG22 } from '../domain/wcag.js';
import { dateInZone, formatDate } from '../domain/dates.js';
import { journeyFor, fixBy, clockStartFor, validatePolicy, recomputePlan } from '../domain/policy.js';
import {
  isFixed, openFailures, unassessedIssues, conformanceOptions, statusRefusal, syncRows, editRowText, signRow, publishBlockers, publish, staleness, diffVersions, isSigned,
} from '../domain/statement.js';
import { renderHtml, renderMarkdown, publicVersion } from '../domain/statementHtml.js';
import { buildMessages, parseSuggestions } from '../domain/suggest.js';
import { advocateMessages, summaryMessages, parseArgument, parseSummary, pickContenders, isComplete } from '../domain/debate.js';
import { readAudit, MAX_ROWS as MAX_IMPORT } from '../domain/csv.js';
import { conformanceStatus } from '../domain/status.js';
import { commentsToPost, MAX_COMMENTS_PER_RUN } from '../domain/sweep.js';
import { plain } from '../domain/adf.js';
import { pickBugType } from '../domain/issueType.js';
import { CLOSED_ACCOUNT, CLOSED_ACCOUNT_NAME } from '../domain/privacy.js';

const FIELDS = ['summary', 'description', 'labels', 'components', 'resolution', 'created', 'status', 'issuetype', 'project'];
export const todayUtc = () => new Date().toISOString().slice(0, 10);

/**
 * Display names for the people who signed these rows, as { accountId: name }.
 * Names are read from Jira each time and never stored. A signer whose account was closed
 * has had their ID replaced by a marker (the weekly personal data report) and is shown without a name.
 */
const signerNames = async (rows) => {
  const ids = [...new Set((rows || []).map((r) => r.signedBy).filter((id) => id && id !== CLOSED_ACCOUNT))];
  const names = Object.fromEntries((await getUsers(ids)).map((u) => [u.accountId, u.displayName]));
  return { ...names, [CLOSED_ACCOUNT]: CLOSED_ACCOUNT_NAME };
};

/** A Jira issue reduced to what the rules need. */
const normalise = (raw, clock) => ({
  id: raw.id,
  key: raw.key,
  projectKey: raw.fields?.project?.key || String(raw.key).split('-')[0],
  summary: raw.fields?.summary || '',
  descriptionText: plain(raw.fields?.description),
  labels: raw.fields?.labels || [],
  components: (raw.fields?.components || []).map((c) => c.name),
  resolution: raw.fields?.resolution?.name || null,
  status: raw.fields?.status?.name || '',
  // Jira groups every status into 'new', 'indeterminate' or 'done'; used when a workflow sets no resolution.
  statusCategory: raw.fields?.status?.statusCategory?.key || '',
  created: raw.fields?.created,
  clock: clock || raw.properties?.clock || null,
});

/** Every in-scope issue in a project, with its clock data. */
export const loadIssues = async (projectKey, policy) => {
  const jql = `project = "${projectKey}" AND (${policy.scopeJql}) ORDER BY created ASC`;
  const raw = await searchIssues(jql, FIELDS, { properties: ['clock'], max: 2000 });
  return raw.map((r) => normalise(r));
};

export const loadIssue = async (issueKey) => {
  const raw = await getIssue(issueKey, FIELDS);
  return normalise(raw, await readClockProperty(issueKey));
};

/** Is this issue in the project's scope JQL? */
export const inScope = async (issueKey, policy) => {
  const found = await searchIssues(`key = "${issueKey}" AND (${policy.scopeJql})`, ['summary'], { max: 1 });
  return found.length > 0;
};

/* ------------------------------------------------------------------ *
 * Issue panel
 * ------------------------------------------------------------------ */

export const panelState = async (issueKey) => {
  const issue = await loadIssue(issueKey);
  const policy = await getPolicy(issue.projectKey);
  const scoped = await inScope(issueKey, policy);
  const budget = await getBudget();
  const spent = await spentToday();
  const journey = journeyFor(issue, policy, issue.clock?.journey);
  const draft = (await get(keys.draft(issue.projectKey))) || { rows: [] };
  const row = draft.rows.find((r) => r.issueKey === issueKey);
  const zone = policy.timeZone || 'UTC';
  return {
    issue: { key: issue.key, summary: issue.summary, resolution: issue.resolution, created: issue.created, fixed: isFixed(issue, policy.fixedResolutions || []) },
    // Where the clock would start if this bug were confirmed now (the same rule confirm uses).
    clockStart: clockStartFor({ created: dateInZone(issue.created, zone), foundOn: issue.clock?.foundOn, today: dateInZone(new Date().toISOString(), zone), policy }),
    inScope: scoped,
    scopeJql: policy.scopeJql,
    policy: { version: policy.version, target: policy.target, journeys: policy.journeys, days: policy.days },
    clock: issue.clock,
    journey,
    ai: { enabled: budget.enabled, spentTodayUsd: spent.usd, capUsd: budget.dailyCapUsd },
    canEdit: await canEditIssue(issueKey),
    statementRow: row ? { signed: isSigned(row), signedBy: row.signedBy } : null,
    today: todayUtc(),
  };
};

const saveClock = async (issue, clock, who, what) => {
  await writeClockProperty(issue.key, clock);
  await writeFixBy(issue.id, clock.state === 'confirmed' ? clock.fixBy : null);
  await rememberProject(issue.projectKey);
  await audit(issue.projectKey, { who, what, issueKey: issue.key, fixBy: clock.fixBy || null, criterion: clock.criterion || null });
  log('clock.saved', { issueKey: issue.key, state: clock.state, what });
  return clock;
};

/** Ask Forge LLM for up to three criteria. Suggestions are stored; nothing is confirmed. */
export const suggest = async (issueKey, accountId) => {
  // A suggestion spends the site's AI budget and is saved on the issue, so it needs edit permission.
  if (!(await canEditIssue(issueKey))) throw new Error('You need permission to edit this issue to ask for suggestions.');
  const issue = await loadIssue(issueKey);
  const policy = await getPolicy(issue.projectKey);
  const res = await budgetedChat({
    purpose: 'suggest',
    model: policy.model,
    messages: buildMessages(issue.summary, issue.descriptionText),
    maxTokens: 800,
  });
  const suggestions = parseSuggestions(res.text).map((s) => ({ ...s, model: res.model, at: new Date().toISOString() }));
  const clock = {
    ...(issue.clock || {}),
    state: issue.clock?.state === 'confirmed' ? 'confirmed' : 'suggested',
    suggestions,
    suggestedBy: accountId,
  };
  await writeClockProperty(issue.key, clock);
  await audit(issue.projectKey, { who: accountId, what: 'suggest', issueKey, suggestions: suggestions.map((s) => s.sc), usd: res.costUsd });
  return { suggestions, costUsd: res.costUsd };
};

/** A person confirms the criterion and journey; code sets the fix-by date. */
export const confirm = async (issueKey, { criterion, journeyKey }, accountId) => {
  const sc = WCAG22[criterion];
  if (!sc) throw new Error(`${criterion} is not a WCAG 2.2 success criterion.`);
  if (sc.obsolete) throw new Error(`${criterion} ${sc.name} is obsolete in WCAG 2.2. Choose 4.1.2 Name, Role, Value or 1.3.1 Info and Relationships instead.`);
  if (!(await canEditIssue(issueKey))) throw new Error('You need permission to edit this issue to confirm it.');
  const issue = await loadIssue(issueKey);
  const policy = await getPolicy(issue.projectKey);
  const journey = journeyFor(issue, policy, journeyKey);
  const zone = policy.timeZone || 'UTC';
  // The clock starts when the team first knew (the audit's found-on date, or the day the
  // bug was raised), or today if the policy says the clock starts on confirmation.
  const start = clockStartFor({
    created: dateInZone(issue.created, zone),
    foundOn: issue.clock?.foundOn,
    today: dateInZone(new Date().toISOString(), zone),
    policy,
  });
  const clockStart = start.date;
  const result = fixBy({ clockStart, clockFrom: start.from, level: sc.level, tier: journey.tier, policy, extension: issue.clock?.extension });
  const clock = {
    ...(issue.clock || {}),
    state: 'confirmed',
    criterion,
    level: sc.level,
    journey: journey.key,
    tier: journey.tier,
    confirmedBy: accountId,
    confirmedAt: new Date().toISOString(),
    clockStart,
    clockFrom: start.from,
    fixBy: result.fixBy,
    fixByReason: result.reason,
    policyVersion: policy.version,
    comments: issue.clock?.comments || {},
  };
  return saveClock(issue, clock, accountId, `confirm ${criterion} on ${journey.key}`);
};

export const markNotFailure = async (issueKey, reason, accountId) => {
  if (!(await canEditIssue(issueKey))) throw new Error('You need permission to edit this issue.');
  const issue = await loadIssue(issueKey);
  const clock = { ...(issue.clock || {}), state: 'not-a-failure', reason: String(reason || '').slice(0, 500), decidedBy: accountId, decidedAt: new Date().toISOString(), fixBy: null };
  return saveClock(issue, clock, accountId, 'not a conformance failure');
};

export const reopenAssessment = async (issueKey, accountId) => {
  if (!(await canEditIssue(issueKey))) throw new Error('You need permission to edit this issue.');
  const issue = await loadIssue(issueKey);
  // The audit's found-on date is a fact about the bug, so it survives a reopened assessment.
  const clock = {
    suggestions: issue.clock?.suggestions || [],
    state: issue.clock?.suggestions?.length ? 'suggested' : 'new',
    fixBy: null,
    ...(issue.clock?.foundOn ? { foundOn: issue.clock.foundOn } : {}),
  };
  return saveClock(issue, clock, accountId, 'reopen assessment');
};

/** An extension needs a reason and is capped at 90 days; it is audited and shown on the issue. */
export const extend = async (issueKey, { days, reason }, accountId) => {
  const d = Number(days);
  if (!Number.isInteger(d) || d < 1 || d > 90) throw new Error('An extension is 1 to 90 days.');
  if (String(reason || '').trim().length < 10) throw new Error('Give a reason of at least 10 characters. It is kept in the audit log.');
  if (!(await canEditIssue(issueKey))) throw new Error('You need permission to edit this issue.');
  const issue = await loadIssue(issueKey);
  if (issue.clock?.state !== 'confirmed') throw new Error('Confirm the criterion first.');
  const policy = await getPolicy(issue.projectKey);
  const extension = { days: d, reason: String(reason).trim().slice(0, 300), by: accountId, at: new Date().toISOString() };
  const result = fixBy({ clockStart: issue.clock.clockStart, clockFrom: issue.clock.clockFrom, level: issue.clock.level, tier: issue.clock.tier, policy, extension });
  const clock = { ...issue.clock, extension, fixBy: result.fixBy, fixByReason: result.reason };
  return saveClock(issue, clock, accountId, `extend ${d} days`);
};

/** The AI second opinion: two advocates and a neutral summary. Capped at one per issue per day. */
export const secondOpinion = async (issueKey, accountId) => {
  // Three model calls from the site's AI budget, so the same permission as confirming applies.
  if (!(await canEditIssue(issueKey))) throw new Error('You need permission to edit this issue to ask for a second opinion.');
  const issue = await loadIssue(issueKey);
  const policy = await getPolicy(issue.projectKey);
  const pair = pickContenders(issue.clock?.suggestions);
  if (!pair) throw new Error('A second opinion needs at least two suggestions. Run Suggest first.');
  const cacheKey = keys.debate(issueKey, todayUtc());
  const cached = await get(cacheKey);
  // Reuse only an opinion marked complete. Entries saved before the flag existed may hold a
  // cut-off reply (19 Dec), so they are ignored and asked again.
  if (cached?.complete) return { ...cached, cached: true };
  const [a, b] = pair;
  // Output caps leave room for the JSON wrapper around a 60-word argument and a 2-sentence
  // summary. 300 and 200 were too tight: a live run on 19 Dec hit them exactly and the JSON
  // was cut off; a second run hit a 400 summary cap too, so the summary (the last call) gets
  // the budget's full per-call ceiling (maxTokensPerCall, 800). The advocates came back in full at 600.
  const [ra, rb] = await Promise.all([
    budgetedChat({ purpose: 'debate-for', model: policy.model, messages: advocateMessages(a, b, issue.summary, issue.descriptionText), maxTokens: 600 }),
    budgetedChat({ purpose: 'debate-against', model: policy.model, messages: advocateMessages(b, a, issue.summary, issue.descriptionText), maxTokens: 600 }),
  ]);
  const argA = parseArgument(ra.text);
  const argB = parseArgument(rb.text);
  // With neither argument there is nothing to summarise, so that call is skipped (no cost).
  const rs = argA.missing && argB.missing
    ? { text: '', costUsd: 0 }
    : await budgetedChat({ purpose: 'debate-summary', model: policy.model, messages: summaryMessages(a, b, argA, argB), maxTokens: 800 });
  const summary = parseSummary(rs.text);
  const complete = isComplete(argA, argB, summary);
  const out = { a: { sc: a, ...argA }, b: { sc: b, ...argB }, summary, complete, costUsd: ra.costUsd + rb.costUsd + rs.costUsd };
  // Only a complete opinion is kept for the day. An incomplete one is not cached, so asking
  // again makes a fresh attempt (still inside the daily AI budget) instead of replaying the gap.
  if (complete) await set(cacheKey, out, 60 * 60 * 26);
  await audit(issue.projectKey, { who: accountId, what: 'second opinion', issueKey, pair });
  return out;
};

/* ------------------------------------------------------------------ *
 * Project page: overview and clock
 * ------------------------------------------------------------------ */

export const clockView = async (projectKey) => {
  const policy = await getPolicy(projectKey);
  const issues = await loadIssues(projectKey, policy);
  const latest = await get(keys.latest(projectKey));
  const published = latest?.n ? await get(keys.version(projectKey, latest.n)) : null;
  const today = todayUtc();
  const status = conformanceStatus({ issues, policy, published, today });
  const rows = issues.map((i) => ({
    key: i.key,
    summary: i.summary,
    state: i.clock?.state || 'new',
    criterion: i.clock?.criterion || '',
    level: i.clock?.level || '',
    journey: i.clock?.state === 'confirmed' ? i.clock.journey : '',
    fixBy: i.clock?.state === 'confirmed' ? i.clock.fixBy : null,
    resolution: i.resolution,
    fixed: isFixed(i, policy.fixedResolutions || []),
    extended: Boolean(i.clock?.extension),
  }));
  return {
    projectKey,
    today,
    policyVersion: policy.version,
    target: policy.target,
    counts: {
      inScope: issues.length,
      notAssessed: unassessedIssues(issues, policy).length,
      open: status.openConfirmedFailures,
      overdue: status.overdue,
      due7: status.dueWithin7Days,
    },
    fullyPossible: status.fullyConformantPossible,
    statement: status.statement,
    rows,
  };
};

/* ------------------------------------------------------------------ *
 * Statement
 * ------------------------------------------------------------------ */

const EMPTY_HEADER = { organisation: '', scope: '', scopeUrl: '', contact: '', method: '', enforcement: '' };

/** The draft, brought in line with Jira every time it is opened. */
export const statementView = async (projectKey) => {
  const policy = await getPolicy(projectKey);
  const issues = await loadIssues(projectKey, policy);
  const failures = openFailures(issues, policy);
  const pending = unassessedIssues(issues, policy);
  const draft = (await get(keys.draft(projectKey))) || { header: EMPTY_HEADER, status: 'partially', rows: [] };
  const sync = syncRows(failures, draft.rows);
  const next = { ...draft, rows: sync.rows };
  if (sync.added.length || sync.removed.length || sync.changed.length) {
    await set(keys.draft(projectKey), next);
  }
  const latest = await get(keys.latest(projectKey));
  const published = latest?.n ? await get(keys.version(projectKey, latest.n)) : null;
  const names = await signerNames(next.rows);
  const versions = (await list(`statement:${projectKey}:v`)).map((e) => ({ n: e.value.n, publishedAt: e.value.publishedAt, status: e.value.status, rows: e.value.rows.length }));
  return {
    draft: { ...next, rows: next.rows.map((r) => ({ ...r, signed: isSigned(r), signedByName: names[r.signedBy] || '' })) },
    sync,
    options: conformanceOptions(failures, policy.target, pending),
    pendingIssues: pending.map((i) => ({ key: i.key, summary: i.summary })),
    blockers: publishBlockers(next, failures, policy.target, published, pending),
    target: policy.target,
    published: published ? { n: published.n, publishedAt: published.publishedAt, status: published.status } : null,
    stale: staleness(published, failures, todayUtc()),
    versions: versions.sort((x, y) => y.n - x.n),
    canPublish: await canAdministerProject(projectKey),
  };
};

const mustAdmin = async (projectKey) => {
  if (!(await canAdministerProject(projectKey))) throw new Error('Only a project admin can do this.');
};

export const saveHeader = async (projectKey, header, status, accountId) => {
  await mustAdmin(projectKey);
  // The "fully conformant" lock is enforced here too, not only by the disabled radio button.
  if (status) {
    const policy = await getPolicy(projectKey);
    const issues = await loadIssues(projectKey, policy);
    const refusal = statusRefusal(status, openFailures(issues, policy), policy.target, unassessedIssues(issues, policy));
    if (refusal) throw new Error(refusal);
  }
  const draft = (await get(keys.draft(projectKey))) || { header: EMPTY_HEADER, status: 'partially', rows: [] };
  const clean = Object.fromEntries(Object.keys(EMPTY_HEADER).map((k) => [k, String(header?.[k] ?? draft.header?.[k] ?? '').slice(0, 1000)]));
  await set(keys.draft(projectKey), { ...draft, header: clean, status: status || draft.status });
  await audit(projectKey, { who: accountId, what: 'edit statement details' });
};

export const editRow = async (projectKey, issueKey, text, accountId) => {
  await mustAdmin(projectKey);
  const draft = await get(keys.draft(projectKey));
  const rows = draft.rows.map((r) => (r.issueKey === issueKey ? editRowText(r, String(text).slice(0, 1000)) : r));
  await set(keys.draft(projectKey), { ...draft, rows });
  await audit(projectKey, { who: accountId, what: 'edit statement row', issueKey });
};

export const signStatementRow = async (projectKey, issueKey, accountId) => {
  await mustAdmin(projectKey);
  const draft = await get(keys.draft(projectKey));
  const row = draft.rows.find((r) => r.issueKey === issueKey);
  if (!row) throw new Error(`No statement row for ${issueKey}.`);
  if (!String(row.text || '').trim()) throw new Error('Write the row text before signing it.');
  const rows = draft.rows.map((r) => (r.issueKey === issueKey ? signRow(r, accountId, new Date().toISOString()) : r));
  await set(keys.draft(projectKey), { ...draft, rows });
  await audit(projectKey, { who: accountId, what: 'sign statement row', issueKey });
};

export const publishStatement = async (projectKey, accountId) => {
  await mustAdmin(projectKey);
  const policy = await getPolicy(projectKey);
  const issues = await loadIssues(projectKey, policy);
  const failures = openFailures(issues, policy);
  const pending = unassessedIssues(issues, policy);
  const draft = await get(keys.draft(projectKey));
  const latest = (await get(keys.latest(projectKey))) || { n: 0 };
  const previous = latest.n ? await get(keys.version(projectKey, latest.n)) : null;
  const n = (latest.n || 0) + 1;
  const version = publish(draft, failures, policy.target, { n, by: accountId, at: new Date().toISOString(), latest: previous, pending });
  // A published version is never overwritten: refuse if this number is somehow taken.
  if (await get(keys.version(projectKey, n))) throw new Error(`Version ${n} already exists and cannot be changed. Reload and try again.`);
  await set(keys.version(projectKey, n), version);
  await set(keys.latest(projectKey), { n, needsReview: false, reasons: [] });
  await audit(projectKey, { who: accountId, what: `publish statement v${n}`, sha256: version.sha256 });
  return { n, sha256: version.sha256 };
};

/**
 * Rendered published version (or null). `format` is html, md or json. Every format is
 * meant to be shared outside Jira (the public page, the API, the admin's export), so none
 * of them names a person.
 */
export const renderPublished = async (projectKey, format = 'html', n) => {
  const latest = await get(keys.latest(projectKey));
  const which = n || latest?.n;
  if (!which) return null;
  const v = await get(keys.version(projectKey, which));
  if (!v) return null;
  if (format === 'json') return publicVersion(v);
  return format === 'md' ? renderMarkdown(v) : renderHtml(v);
};

export const versionDiff = async (projectKey, n) => {
  const [a, b] = await Promise.all([get(keys.version(projectKey, n - 1)), get(keys.version(projectKey, n))]);
  return diffVersions(a, b);
};

/* ------------------------------------------------------------------ *
 * Policy
 * ------------------------------------------------------------------ */

export const previewPolicy = async (projectKey, next) => {
  await mustAdmin(projectKey);
  const errors = validatePolicy(next);
  if (errors.length) return { errors, changes: [] };
  const current = await getPolicy(projectKey);
  const issues = await loadIssues(projectKey, next);
  return { errors: [], changes: recomputePlan(issues, { ...next, version: current.version + 1 }) };
};

/** Save a policy and apply the date changes the person previewed. */
export const savePolicy = async (projectKey, next, accountId) => {
  await mustAdmin(projectKey);
  const errors = validatePolicy(next);
  if (errors.length) throw new Error(errors.join(' '));
  const current = await getPolicy(projectKey);
  const saved = { ...next, version: current.version + 1, savedBy: accountId, savedAt: new Date().toISOString() };
  await set(keys.policy(projectKey), saved);
  await rememberProject(projectKey);
  const issues = await loadIssues(projectKey, saved);
  const changes = recomputePlan(issues, saved);
  // A few changes are written now; a large backlog goes to the clock-jobs queue, which is
  // not bound by the 25-second resolver limit. Either way the same applyRecompute runs.
  const queued = changes.length > INLINE_RECOMPUTE;
  if (queued) await new Queue({ key: 'clock-jobs' }).push({ body: { job: 'recompute', projectKey, version: saved.version } });
  else await applyRecompute(projectKey, saved.version, issues);
  await audit(projectKey, { who: accountId, what: `save policy v${saved.version}`, changed: changes.length, queued });
  return { version: saved.version, changed: changes.length, queued };
};

const INLINE_RECOMPUTE = 25;

/** Write the new fix-by dates for one saved policy version. Safe to run twice. */
export const applyRecompute = async (projectKey, version, loaded) => {
  const policy = await getPolicy(projectKey);
  if (policy.version !== version) return { skipped: 'a newer policy was saved' };
  const issues = loaded || (await loadIssues(projectKey, policy));
  const changes = recomputePlan(issues, policy);
  for (const c of changes) {
    const i = issues.find((x) => x.key === c.key);
    const j = journeyFor(i, policy, i.clock.journey);
    const r = fixBy({ clockStart: i.clock.clockStart, clockFrom: i.clock.clockFrom, level: i.clock.level, tier: j.tier, policy, extension: i.clock.extension });
    await writeClockProperty(i.key, { ...i.clock, tier: j.tier, fixBy: r.fixBy, fixByReason: r.reason, policyVersion: policy.version });
    await writeFixBy(i.id, r.fixBy);
  }
  log('policy.recompute', { projectKey, version, changed: changes.length });
  return { changed: changes.length };
};

/** After a change in Jira (resolution, labels), re-check whether the published statement still matches. */
export const refreshStatementCheck = async (projectKey) => {
  const latest = await get(keys.latest(projectKey));
  if (!latest?.n) return null;
  const policy = await getPolicy(projectKey);
  const failures = openFailures(await loadIssues(projectKey, policy), policy);
  const published = await get(keys.version(projectKey, latest.n));
  const reasons = staleness(published, failures, todayUtc());
  await set(keys.latest(projectKey), { ...latest, needsReview: reasons.length > 0, reasons: reasons.map((r) => r.text) });
  return reasons.length;
};

/* ------------------------------------------------------------------ *
 * Bring your own data
 * ------------------------------------------------------------------ */


export const previewImport = async (projectKey, csvText) => {
  const policy = await getPolicy(projectKey);
  return readAudit(csvText, policy.journeys.map((j) => j.key), todayUtc());
};

/** Create one issue per valid row, labelled so it is in scope. Criterion and journey go into the description for a person to confirm. */
export const applyImport = async (projectKey, csvText, accountId) => {
  await mustAdmin(projectKey);
  const policy = await getPolicy(projectKey);
  const { rows } = readAudit(csvText, policy.journeys.map((j) => j.key), todayUtc());
  if (rows.length > MAX_IMPORT) throw new Error(`An import can create at most ${MAX_IMPORT} issues at a time. Split the file and import it in parts.`);
  const project = await getProject(projectKey);
  const bug = pickBugType(project.issueTypes);
  if (!bug) throw new Error('This space has no Bug, Task or other standard work type to create the bugs as. Add one in Space settings, Work types.');
  const created = [];
  for (const r of rows.filter((x) => x.summary && x.summary.length <= 250)) {
    const lines = [
      r.description,
      r.page && `Page or component: ${r.page}`,
      r.criterion && `Criterion named in the audit: ${r.criterion} (confirm it in the Conformance Clock panel).`,
      r.foundOn && `Found by the audit on ${formatDate(r.foundOn)}. The fix-by clock starts on that day.`,
    ]
      .filter(Boolean)
      .join('\n\n');
    const res = await createIssue({
      projectKey,
      issueTypeId: bug.id,
      summary: r.summary,
      descriptionText: lines,
      labels: ['accessibility', 'imported-audit', ...(r.journey ? [`journey-${r.journey}`] : [])],
    });
    // Keep the audit's found-on date on the issue; confirm() starts the clock there.
    if (r.foundOn) await writeClockProperty(res.key, { state: 'new', foundOn: r.foundOn });
    created.push(res.key);
  }
  await audit(projectKey, { who: accountId, what: `import ${created.length} issues` });
  return { created };
};

/* ------------------------------------------------------------------ *
 * Status (Rovo action, MCP tool, developer API)
 * ------------------------------------------------------------------ */

export const status = async (projectKey, journey) => {
  const policy = await getPolicy(projectKey);
  const issues = await loadIssues(projectKey, policy);
  const latest = await get(keys.latest(projectKey));
  const published = latest?.n ? await get(keys.version(projectKey, latest.n)) : null;
  return { project: projectKey, ...conformanceStatus({ issues, policy, published, today: todayUtc(), journey }) };
};

export const explainFixBy = async (issueKey) => {
  const issue = await loadIssue(issueKey);
  if (issue.clock?.state !== 'confirmed') {
    return { issueKey, fixBy: null, explanation: `${issueKey} has no fix-by date because no person has confirmed a WCAG criterion for it yet.` };
  }
  const c = issue.clock;
  return {
    issueKey,
    criterion: c.criterion,
    criterionName: WCAG22[c.criterion]?.name,
    level: c.level,
    journey: c.journey,
    fixBy: c.fixBy,
    explanation: c.fixByReason,
    confirmedBy: c.confirmedBy,
    extension: c.extension || null,
  };
};

/* ------------------------------------------------------------------ *
 * Daily sweep
 * ------------------------------------------------------------------ */

export const sweepProject = async (projectKey) => {
  const policy = await getPolicy(projectKey);
  const issues = await loadIssues(projectKey, policy);
  const failures = openFailures(issues, policy);
  const today = todayUtc();
  // At most MAX_COMMENTS_PER_RUN reminders per project per run, most urgent first, so
  // confirming a large old backlog cannot flood a team with comments. The rest wait for
  // the next run (each threshold is still posted once per issue).
  const due = commentsToPost(failures, today);
  const toPost = due.slice(0, MAX_COMMENTS_PER_RUN);
  let posted = 0;
  const errors = [];
  for (const c of toPost) {
    try {
      await addComment(c.key, c.text);
      const i = failures.find((f) => f.key === c.key);
      await writeClockProperty(c.key, { ...i.clock, comments: { ...(i.clock.comments || {}), [c.threshold]: new Date().toISOString() } });
      posted += 1;
    } catch (err) {
      errors.push(`${c.key}: ${String(err.message).slice(0, 120)}`);
    }
  }
  const latest = await get(keys.latest(projectKey));
  if (latest?.n) {
    const published = await get(keys.version(projectKey, latest.n));
    const reasons = staleness(published, failures, today);
    await set(keys.latest(projectKey), { ...latest, needsReview: reasons.length > 0, reasons: reasons.map((r) => r.text) });
  }
  const health = { lastSweep: new Date().toISOString(), checked: issues.length, open: failures.length, commented: posted, held: due.length - toPost.length, errors };
  await set(keys.health(projectKey), health);
  log('sweep.project', { projectKey, checked: issues.length, posted, errors: errors.length });
  return health;
};

/** "Run the check now" from the Health tab. It posts comments, so only a project admin may run it. */
export const sweepNow = async (projectKey, accountId) => {
  await mustAdmin(projectKey);
  const health = await sweepProject(projectKey);
  await audit(projectKey, { who: accountId, what: `run the daily check by hand (${health.commented} ${health.commented === 1 ? 'comment' : 'comments'})` });
  return health;
};

/**
 * "Run the report now" from the Health tab. The personal data report covers the whole site,
 * so only a Jira admin may start it. The work itself runs on the queue, as the weekly job does.
 */
export const privacyReportNow = async (projectKey, accountId) => {
  if (!(await canAdministerJira())) throw new Error('The personal data report covers the whole site, so only a Jira admin can start it.');
  await new Queue({ key: 'clock-jobs' }).push({ body: { job: 'privacy' } });
  await audit(projectKey, { who: accountId, what: 'start the personal data report by hand' });
};

export const healthView = async (projectKey) => {
  const [health, spent, budget, auditLog, privacyLast, jiraAdmin] = await Promise.all([
    get(keys.health(projectKey)),
    spentToday(),
    getBudget(),
    list(`audit:${projectKey}:`, 3000), // oldest first, so read enough to reach the newest 50
    get(keys.privacyLast()),
    canAdministerJira(),
  ]);
  return {
    health: health || null,
    ai: { enabled: budget.enabled, capUsd: budget.dailyCapUsd, spentTodayUsd: spent.usd, callsToday: spent.calls, canSwitch: jiraAdmin },
    // The last personal data report: counts only, never an account ID.
    privacy: { last: privacyLast || null, canRun: jiraAdmin },
    canRunCheck: await canAdministerProject(projectKey),
    audit: auditLog.map((e) => e.value).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 50),
  };
};

/** The AI switch and its budget cover the whole site, so only a Jira admin may change it. */
export const setAiEnabled = async (projectKey, enabled, accountId) => {
  if (!(await canAdministerJira())) throw new Error('AI suggestions are switched on or off for the whole site, so only a Jira admin can do this.');
  const budget = await getBudget();
  await set(keys.budget(), { ...budget, enabled: Boolean(enabled) });
  await audit(projectKey, { who: accountId, what: `AI suggestions ${enabled ? 'on' : 'off'}` });
};
