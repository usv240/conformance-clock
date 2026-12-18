/*
 * The weekly personal data report.
 *
 *   1. Find every Atlassian account ID the app keeps: in its Forge storage, and in the
 *      `clock` issue property of every tracked bug.
 *   2. Report those IDs to Atlassian, which answers with the accounts that were closed.
 *   3. Replace each closed account's ID with a marker, everywhere it is kept.
 *   4. Save the counts for the Health tab. The saved result holds no IDs.
 *
 * It runs with no user (the weekly trigger, or the queue when a Jira admin starts it from
 * the Health tab), so it reads Jira as the app: it has to see every tracked bug, whoever
 * can browse it. It returns counts only, never issue data. Its one Jira write is the app's
 * own `clock` issue property, which is one of the four allowed write routes.
 *
 * It never edits a statement's text, status or sign-off. A row signed by a closed account
 * stays signed; the public page then shows "a former team member" as the signer.
 */
import { searchIssues, writeClockProperty } from '../platform/jira.js';
import { keys, get, set, del, listAll, getProjects, getPolicy } from '../platform/store.js';
import { reportAccounts } from '../platform/privacy.js';
import { log, logError } from '../platform/log.js';
import { collectIds, eraseIds, toReport, nextSeen } from '../domain/privacy.js';

// Records that never hold an account ID (counters and the report's own bookkeeping).
const SKIP = ['rate:', 'llm-usage:', 'privacy:'];
// Day-long caches: if one holds a closed account's ID it is deleted, not rewritten.
const CACHES = ['debate:'];

/**
 * Every bug in a project that carries the app's issue property.
 * Two searches, joined: bugs in the project's scope, and any bug whose clock property has
 * a state (which also finds a bug that was assessed and later lost its label).
 */
const trackedIssues = async (projectKey, errors) => {
  const policy = await getPolicy(projectKey);
  const queries = [
    `project = "${projectKey}" AND (${policy.scopeJql})`,
    `project = "${projectKey}" AND clockState in (new, suggested, confirmed, "not-a-failure")`,
  ];
  const byKey = new Map();
  for (const jql of queries) {
    try {
      const found = await searchIssues(jql, ['project'], { who: 'app', properties: ['clock'], max: 2000 });
      for (const i of found) if (i.properties?.clock) byKey.set(i.key, { key: i.key, clock: i.properties.clock });
    } catch (err) {
      logError('privacy.search', err, { projectKey });
      errors.push(`${projectKey}: one search for tracked bugs did not run.`);
    }
  }
  return [...byKey.values()];
};

/**
 * Run the report once. `trigger` is 'schedule' or 'person' and is saved with the result.
 * Returns the saved result: counts and plain-language errors, no account IDs.
 */
export const runPersonalDataReport = async (trigger = 'schedule') => {
  const now = new Date().toISOString();
  const errors = [];

  // 1. Everything the app keeps.
  const records = (await listAll()).filter((r) => !SKIP.some((p) => r.key.startsWith(p)));
  const issues = [];
  for (const p of await getProjects()) issues.push(...(await trackedIssues(p, errors)));
  const ids = new Set();
  for (const r of records) collectIds(r.value, ids);
  for (const i of issues) collectIds(i.clock, ids);

  // 2. Report. If Atlassian does not answer, nothing is erased and the times are kept.
  const seen = (await get(keys.privacySeen())) || {};
  let updates = null;
  try {
    updates = await reportAccounts(toReport(ids, seen, now));
  } catch (err) {
    logError('privacy.report', err);
    errors.push(String(err.message || err));
  }

  // 3. Erase closed accounts.
  const closed = new Set((updates || []).filter((u) => u.status === 'closed').map((u) => u.accountId));
  let recordsChanged = 0;
  let issuesChanged = 0;
  if (closed.size) {
    for (const r of records) {
      const e = eraseIds(r.value, closed);
      if (!e.changed) continue;
      if (CACHES.some((p) => r.key.startsWith(p))) await del(r.key);
      else await set(r.key, e.value);
      recordsChanged += 1;
    }
    for (const i of issues) {
      const e = eraseIds(i.clock, closed);
      if (!e.changed) continue;
      try {
        await writeClockProperty(i.key, e.value);
        issuesChanged += 1;
      } catch (err) {
        logError('privacy.erase', err, { key: i.key });
        errors.push(`${i.key}: the closed account could not be removed from this bug.`);
      }
    }
  }
  if (updates) await set(keys.privacySeen(), nextSeen(ids, seen, updates, now));

  // 4. Counts only.
  const last = {
    at: now,
    trigger,
    reported: updates ? ids.size : 0,
    closed: closed.size,
    updated: (updates || []).filter((u) => u.status === 'updated').length,
    recordsScanned: records.length,
    issuesScanned: issues.length,
    recordsChanged,
    issuesChanged,
    errors,
  };
  await set(keys.privacyLast(), last);
  log('privacy.done', { ...last, errors: errors.length });
  return last;
};
