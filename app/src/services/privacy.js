/*
 * The weekly personal data report.
 *
 *   1. Find every Atlassian account ID the app keeps: in its Forge storage, and in the
 *      `clock` issue property of every bug on the site that has one.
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
 * stays signed; the Statement tab then shows "a former team member" as the signer.
 */
import { searchIssues, readClockProperty, writeClockProperty } from '../platform/jira.js';
import { keys, get, set, del, listAll, getProjects, getPolicy } from '../platform/store.js';
import { reportAccounts } from '../platform/privacy.js';
import { log, logError } from '../platform/log.js';
import { collectIds, eraseIds, toReport, nextSeen } from '../domain/privacy.js';

// Records that never hold an account ID (counters and the report's own bookkeeping).
const SKIP = ['rate:', 'llm-usage:', 'privacy:'];
// Day-long caches: if one holds a closed account's ID it is deleted, not rewritten.
const CACHES = ['debate:'];
// A published statement version: statement:<project>:v0001
const PUBLISHED_VERSION = /^statement:.+:v\d+$/;
const MAX_RECORDS = 20000;
const MAX_ISSUES = 5000;

/**
 * Every bug on the site that carries the app's issue property, as [{ key, clock }].
 * The first search covers the whole site, so it also finds a bug in a project that never
 * saved a policy, and a bug that was moved to another project. The per-project searches
 * are a second net for a bug whose property has not been indexed yet.
 */
const trackedIssues = async (errors) => {
  const queries = ['clockState in (new, suggested, confirmed, "not-a-failure")'];
  for (const p of await getProjects()) {
    const policy = await getPolicy(p);
    queries.push(`project = "${p}" AND (${policy.scopeJql})`);
  }
  const byKey = new Map();
  for (const jql of queries) {
    try {
      const found = await searchIssues(jql, ['project'], { who: 'app', properties: ['clock'], max: MAX_ISSUES });
      if (found.length >= MAX_ISSUES) errors.push(`More than ${MAX_ISSUES} tracked bugs matched one search; the rest were not looked at.`);
      for (const i of found) if (i.properties?.clock) byKey.set(i.key, { key: i.key, clock: i.properties.clock });
    } catch (err) {
      logError('privacy.search', err);
      errors.push('One search for tracked bugs did not run.');
    }
  }
  return [...byKey.values()];
};

/**
 * Remove closed accounts from one stored record. The record is read again just before it
 * is written, so a change someone made while the report was running is kept.
 * Returns true if the record was changed.
 */
const eraseRecord = async (key, closed, now) => {
  const e = eraseIds(await get(key), closed);
  if (!e.changed) return false;
  if (CACHES.some((p) => key.startsWith(p))) {
    await del(key);
  } else if (PUBLISHED_VERSION.test(key)) {
    // A published version is frozen and its sha256 was announced when it was published.
    // That hash covered the signer's ID, so say plainly when and why the record changed.
    await set(key, {
      ...e.value,
      personalDataErased: { at: now, note: 'A closed account ID was replaced. The sha256 is the hash at publication; the text, criteria and dates are unchanged.' },
    });
  } else {
    await set(key, e.value);
  }
  return true;
};

/** The same for one bug's `clock` issue property, read again just before it is written. */
const eraseIssue = async (issueKey, closed) => {
  const e = eraseIds(await readClockProperty(issueKey), closed);
  if (!e.changed) return false;
  await writeClockProperty(issueKey, e.value);
  return true;
};

/**
 * Run the report once. `trigger` is 'schedule' or 'person' and is saved with the result.
 * Returns the saved result: counts and plain-language errors, no account IDs.
 */
export const runPersonalDataReport = async (trigger = 'schedule') => {
  const now = new Date().toISOString();
  const errors = [];

  // 1. Everything the app keeps.
  const { records, truncated } = await listAll({ skip: SKIP, max: MAX_RECORDS });
  if (truncated) errors.push(`The app keeps more than ${MAX_RECORDS} records; the rest were not looked at.`);
  const issues = await trackedIssues(errors);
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

  // 3. Erase closed accounts. One failure is recorded and the rest still run.
  const closed = new Set((updates || []).filter((u) => u.status === 'closed').map((u) => u.accountId));
  let recordsChanged = 0;
  let issuesChanged = 0;
  let eraseFailures = 0;
  if (closed.size) {
    for (const r of records.filter((x) => eraseIds(x.value, closed).changed)) {
      try {
        if (await eraseRecord(r.key, closed, now)) recordsChanged += 1;
      } catch (err) {
        eraseFailures += 1;
        logError('privacy.erase.record', err);
        errors.push('A closed account could not be removed from one stored record.');
      }
    }
    for (const i of issues.filter((x) => eraseIds(x.clock, closed).changed)) {
      try {
        if (await eraseIssue(i.key, closed)) issuesChanged += 1;
      } catch (err) {
        eraseFailures += 1;
        logError('privacy.erase.issue', err, { key: i.key });
        errors.push(`${i.key}: the closed account could not be removed from this bug.`);
      }
    }
  }
  // A closed account that could not be removed everywhere is reported again next time.
  if (updates) await set(keys.privacySeen(), nextSeen(ids, seen, updates, now, eraseFailures === 0));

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
    errors: [...new Set(errors)],
  };
  await set(keys.privacyLast(), last);
  log('privacy.done', { ...last, errors: last.errors.length });
  return last;
};
