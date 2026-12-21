/*
 * The accessibility statement engine.
 *
 * Rules enforced here (and tested in test/domain.test.js and test/statement.test.js):
 *   1. "Fully conformant" can't be chosen while any confirmed failure at or below the
 *      target level is still open, or while any in-scope bug has not been assessed yet
 *      (it might be a failure). Closing a bug as Won't Fix does not count as fixed.
 *   2. Every such open failure has exactly one row. A row can't be deleted while its
 *      bug is open, and its criterion and fix-by date come from Jira, not the editor.
 *   3. A row is signed by a named person. The signature is bound to a hash of the
 *      row's content, so editing a signed row clears the signature.
 *   4. Publishing needs every row signed, an allowed status and a complete header.
 *      A published version is frozen and hashed.
 */
import { createHash } from 'node:crypto';
import { WCAG22, withinTarget } from './wcag.js';

export const STATUSES = ['fully', 'partially', 'not'];
export const STATUS_LABELS = {
  fully: 'Fully conformant',
  partially: 'Partially conformant',
  not: 'Not conformant',
};
export const REQUIRED_HEADER = ['organisation', 'scope', 'scopeUrl', 'contact'];
/** A "fully conformant" claim needs an assessment method at least this long. */
export const MIN_METHOD = 20;
/** The names people see for the statement details, used in messages. */
export const HEADER_LABELS = {
  organisation: 'Organisation',
  scope: 'What the statement covers',
  scopeUrl: 'Address of what it covers',
  contact: 'How people report a problem',
  method: 'How conformance was assessed',
  enforcement: 'Enforcement procedure (EU public bodies)',
};

const sha256 = (s) => createHash('sha256').update(s).digest('hex');

/**
 * Has this issue been fixed, as far as Jira shows?
 *   - When the issue has a resolution, the resolution decides: it must be on the policy's
 *     list (Fixed, Done by default). Won't Fix or Duplicate do not count as fixed.
 *   - Some workflows never set a resolution. Then the issue counts as fixed only when its
 *     status is in Jira's "Done" category AND the status name is on the same list. A status
 *     such as "Won't do" stays open, which keeps the statement lock on the safe side.
 * issue: { resolution (name or null), status (name), statusCategory ('new'|'indeterminate'|'done') }
 */
export const isFixed = (issue, fixedResolutions = []) => {
  const listed = (name) => fixedResolutions.some((r) => String(r).toLowerCase() === String(name || '').toLowerCase());
  if (issue?.resolution) return listed(issue.resolution);
  return issue?.statusCategory === 'done' && listed(issue.status);
};

/**
 * Is this issue an open, person-confirmed conformance failure?
 * issue: { key, summary, resolution (name or null), clock: { state, criterion, level, fixBy } }
 */
export const isOpenFailure = (issue, fixedResolutions) =>
  issue?.clock?.state === 'confirmed' && !isFixed(issue, fixedResolutions);

/** Open confirmed failures that the statement's target level covers. */
export const openFailures = (issues, policy) =>
  issues.filter((i) => isOpenFailure(i, policy.fixedResolutions) && withinTarget(i.clock.level, policy.target));

/**
 * In-scope bugs nobody has assessed yet (no criterion confirmed and not marked "not a
 * WCAG failure"), leaving out those already resolved as fixed. Any of them could be a
 * failure, so they also block "Fully conformant".
 */
export const unassessedIssues = (issues, policy) =>
  issues.filter(
    (i) => (!i.clock || ['new', 'suggested'].includes(i.clock.state)) && !isFixed(i, policy.fixedResolutions || [])
  );

const keyList = (items) => `${items.slice(0, 5).map((f) => f.key).join(', ')}${items.length > 5 ? ', and more' : ''}`;

/**
 * Which conformance statuses may be chosen now, with the reasons when one is locked.
 * `pending` is the list of in-scope bugs not assessed yet (see unassessedIssues).
 */
export const conformanceOptions = (failures, target, pending = []) => {
  const reasons = [];
  if (failures.length) {
    const n = failures.length;
    reasons.push(`${n} confirmed Level ${target === 'A' ? 'A' : `A or ${target}`} failure${n === 1 ? ' is' : 's are'} still open in Jira (${keyList(failures)}).`);
  }
  if (pending.length) {
    const n = pending.length;
    reasons.push(`${n} bug${n === 1 ? ' is' : 's are'} on the clock but not assessed yet (${keyList(pending)}).`);
  }
  const fully = {
    allowed: reasons.length === 0,
    reason: reasons.join(' '),
    reasons,
    failures: failures.map((f) => f.key),
    pending: pending.map((p) => p.key),
  };
  return { fully, partially: { allowed: true, reason: '' }, not: { allowed: true, reason: '' } };
};

/**
 * May the statement be saved with this status? Returns null when it may, or the reason.
 * The service that saves the statement details calls this before writing, so the lock holds even when the
 * radio button is bypassed.
 */
export const statusRefusal = (status, failures, target, pending = []) => {
  if (status && !STATUSES.includes(status)) return 'Choose a conformance status.';
  const options = conformanceOptions(failures, target, pending);
  if (status && !options[status].allowed) return `"${STATUS_LABELS[status]}" is not available: ${options[status].reason}`;
  return null;
};

/** The hash a signature is bound to: the row's text, criterion and fix-by date. */
export const rowHash = (row) => sha256(JSON.stringify([row.text, row.criterion, row.fixBy]));

/** A row counts as signed only if its content has not changed since it was signed. */
export const isSigned = (row) => Boolean(row.signedBy && row.signedHash && row.signedHash === rowHash(row));

/** Default plain-language text for a new row; a person rewrites it before signing. */
export const defaultRowText = (issue) => {
  const sc = WCAG22[issue.clock.criterion];
  return `${issue.summary.replace(/^\[sample\]\s*/i, '')}. This fails WCAG ${issue.clock.criterion} ${sc ? sc.name : ''}.`.replace(/\s+\./g, '.');
};

/**
 * Bring the draft's rows in line with Jira.
 * Keeps a row's text and signature when its issue is still open; updates the
 * criterion and fix-by from Jira (which clears the signature if they changed);
 * adds rows for new failures; drops rows whose issue is fixed.
 * Returns { rows, added, removed, changed } with issue keys in each list.
 */
export const syncRows = (failures, draftRows = []) => {
  const existing = new Map(draftRows.map((r) => [r.issueKey, r]));
  const added = [];
  const changed = [];
  const rows = failures.map((f) => {
    const prev = existing.get(f.key);
    if (!prev) {
      added.push(f.key);
      return {
        id: f.key,
        issueKey: f.key,
        criterion: f.clock.criterion,
        level: f.clock.level,
        fixBy: f.clock.fixBy || null,
        text: defaultRowText(f),
        signedBy: null,
        signedAt: null,
        signedHash: null,
      };
    }
    const next = { ...prev, criterion: f.clock.criterion, level: f.clock.level, fixBy: f.clock.fixBy || null };
    if (next.criterion !== prev.criterion || next.fixBy !== prev.fixBy) changed.push(f.key);
    return next;
  });
  const keep = new Set(failures.map((f) => f.key));
  const removed = draftRows.filter((r) => !keep.has(r.issueKey)).map((r) => r.issueKey);
  return { rows, added, removed, changed };
};

/** Edit a row's plain-language text. Criterion and date can't be edited here. */
export const editRowText = (row, text) => ({ ...row, text: String(text).trim() });

/** Sign a row as a named person. */
export const signRow = (row, accountId, now) => ({
  ...row,
  signedBy: accountId,
  signedAt: now,
  signedHash: rowHash(row),
});

/** What a published version claims, without who published it or when. Used to spot "nothing changed". */
export const claimOf = (v) =>
  JSON.stringify([
    v.target,
    v.status,
    v.header,
    (v.rows || []).map(({ issueKey, criterion, level, fixBy, text, signedBy }) => [issueKey, criterion, level, fixBy, text, signedBy]),
  ]);

/**
 * Every reason the draft can't be published yet; empty when it can.
 * `latest` (optional) is the newest published version: an identical draft is not published again.
 */
export const publishBlockers = (draft, failures, target, latest = null, pending = []) => {
  const blockers = [];
  if (latest && claimOf({ ...draft, target }) === claimOf(latest)) {
    blockers.push(`Nothing has changed since version ${latest.n}.`);
  }
  for (const f of REQUIRED_HEADER) {
    if (!String(draft.header?.[f] || '').trim()) blockers.push(`Fill in "${HEADER_LABELS[f]}" in the statement details.`);
  }
  if (!STATUSES.includes(draft.status)) blockers.push('Choose a conformance status.');
  else {
    const refusal = statusRefusal(draft.status, failures, target, pending);
    if (refusal) blockers.push(refusal);
  }
  // Jira can only show the bugs it knows about. A project with no accessibility bugs in
  // scope would otherwise be free to claim "Fully conformant" on nothing, so that claim
  // must say how the site was assessed (an audit, a tool, a date).
  if (draft.status === 'fully' && String(draft.header?.method || '').trim().length < MIN_METHOD) {
    blockers.push(`Fill in "${HEADER_LABELS.method}" before claiming fully conformant: say who assessed the site, how and when (at least ${MIN_METHOD} characters).`);
  }
  const rowKeys = new Set((draft.rows || []).map((r) => r.issueKey));
  for (const f of failures) {
    if (!rowKeys.has(f.key)) blockers.push(`${f.key} is an open failure with no row in the statement.`);
  }
  for (const r of draft.rows || []) {
    if (!String(r.text || '').trim()) blockers.push(`Row ${r.issueKey} has no text.`);
    if (!isSigned(r)) blockers.push(`Row ${r.issueKey} needs sign-off.`);
  }
  return blockers;
};

/** Freeze a draft as published version `n`. Throws if anything blocks publishing. */
export const publish = (draft, failures, target, { n, by, at, latest = null, pending = [] }) => {
  const blockers = publishBlockers(draft, failures, target, latest, pending);
  if (blockers.length) throw new Error(`Cannot publish: ${blockers.join(' ')}`);
  const body = {
    n,
    target,
    status: draft.status,
    header: draft.header,
    rows: draft.rows.map(({ issueKey, criterion, level, fixBy, text, signedBy, signedAt }) => ({
      issueKey, criterion, level, fixBy, text, signedBy, signedAt,
    })),
    publishedBy: by,
    publishedAt: at,
  };
  return { ...body, sha256: sha256(JSON.stringify(body)) };
};

/**
 * Why a published statement no longer matches Jira. Never changes the public text;
 * it tells the owners a new version is needed.
 */
export const staleness = (published, failures, today) => {
  if (!published) return [];
  const reasons = [];
  const pub = new Map(published.rows.map((r) => [r.issueKey, r]));
  const open = new Set(failures.map((f) => f.key));
  for (const f of failures) {
    if (!pub.has(f.key)) reasons.push({ type: 'new-failure', issueKey: f.key, text: `${f.key} is a confirmed failure not in version ${published.n}.` });
  }
  // A row whose date had already passed when the version was published is not
  // news: the public page says "that date has passed" by itself. Only a date
  // that passes after publishing calls for a new version.
  const publishedOn = String(published.publishedAt || '').slice(0, 10);
  for (const r of published.rows) {
    if (!open.has(r.issueKey)) reasons.push({ type: 'fixed', issueKey: r.issueKey, text: `${r.issueKey} is fixed; version ${published.n} still lists it.` });
    else if (r.fixBy && r.fixBy < today && !(publishedOn && r.fixBy < publishedOn)) reasons.push({ type: 'date-passed', issueKey: r.issueKey, text: `Version ${published.n} promised ${r.issueKey} by ${r.fixBy}; it is still open.` });
  }
  if (published.status === 'fully' && failures.length) {
    reasons.push({ type: 'claim-broken', issueKey: null, text: `Version ${published.n} says fully conformant, but ${failures.length} confirmed failure(s) are open.` });
  }
  return reasons;
};

/** Row-level differences between two published versions (for version history). */
export const diffVersions = (older, newer) => {
  const a = new Map((older?.rows || []).map((r) => [r.issueKey, r]));
  const b = new Map((newer?.rows || []).map((r) => [r.issueKey, r]));
  const added = [...b.keys()].filter((k) => !a.has(k));
  const removed = [...a.keys()].filter((k) => !b.has(k));
  const changed = [...b.keys()].filter((k) => a.has(k) && rowHash(a.get(k)) !== rowHash(b.get(k)));
  return { added, removed, changed, statusChanged: older?.status !== newer?.status };
};
