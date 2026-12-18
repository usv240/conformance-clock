/*
 * Personal data: the app keeps Atlassian account IDs and nothing else about a person.
 * These tests cover finding those IDs, reporting them, and erasing a closed account,
 * and they fail the build if the source stores an account ID under a field the
 * erasure does not know about.
 */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ID_FIELDS, CLOSED_ACCOUNT, isAccountId, collectIds, eraseIds, toReport, nextSeen } from '../src/domain/privacy.js';
import { signRow, isSigned } from '../src/domain/statement.js';

const here = (p) => new URL(p, import.meta.url).href;
const ANA = '712020:1a2b3c4d-1111-2222-3333-444455556666';
const BEN = '5b10ac8d82e05b22cc7d4ef5';
const NOW = '2026-12-18T12:00:00.000Z';

test('an account ID is recognised; markers and other text are not', () => {
  assert.ok(isAccountId(ANA));
  assert.ok(isAccountId(BEN));
  assert.ok(isAccountId('qm:a713c8ea-1a4d-4135-9c85-2a3b4c5d6e7f:5ad6d69abfa3980ce712caae'), 'a portal-only customer ID');
  assert.ok(isAccountId('5b10a2844c20165700ede21g'));
  for (const v of ['app:on-create', CLOSED_ACCOUNT, 'CLOCK-3', '', null, 42, 'Ana Example']) assert.equal(isAccountId(v), false, String(v));
});

test('collectIds finds IDs at any depth, only under the known fields', () => {
  const value = {
    rows: [{ issueKey: 'CLOCK-3', text: `mentions ${BEN} in prose`, signedBy: ANA }, { issueKey: 'CLOCK-6', signedBy: null }],
    extensions: [{ days: 7, by: BEN }],
    suggestedBy: 'app:on-create',
  };
  assert.deepEqual([...collectIds(value)].sort(), [BEN, ANA].sort());
  assert.deepEqual([...collectIds({ note: ANA })], [], 'an ID in free text is not treated as a stored ID');
});

test('eraseIds replaces only the closed account, and reports whether anything changed', () => {
  const value = { who: ANA, what: 'sign statement row', nested: [{ confirmedBy: BEN }, { confirmedBy: ANA }] };
  const out = eraseIds(value, new Set([ANA]));
  assert.equal(out.changed, true);
  assert.deepEqual(out.value, { who: CLOSED_ACCOUNT, what: 'sign statement row', nested: [{ confirmedBy: BEN }, { confirmedBy: CLOSED_ACCOUNT }] });
  assert.equal(value.who, ANA, 'the input is not modified');
  const same = eraseIds(value, new Set(['someone-else-entirely-0000']));
  assert.equal(same.changed, false);
  assert.equal(same.value, value);
});

test('a row signed by a closed account stays signed, with the same text and date', () => {
  const row = signRow({ issueKey: 'CLOCK-3', text: 'Card expiry is not announced.', criterion: '1.3.1', fixBy: '2026-12-22' }, ANA, NOW);
  const { value } = eraseIds(row, new Set([ANA]));
  assert.equal(value.signedBy, CLOSED_ACCOUNT);
  assert.ok(isSigned(value));
  assert.equal(value.text, row.text);
  assert.equal(value.fixBy, row.fixBy);
});

test('toReport and nextSeen keep the first-stored time and drop closed accounts', () => {
  const seen = { [ANA]: '2026-12-01T00:00:00.000Z' };
  const ids = new Set([ANA, BEN]);
  assert.deepEqual(toReport(ids, seen, NOW), [
    { accountId: BEN, updatedAt: NOW },
    { accountId: ANA, updatedAt: '2026-12-01T00:00:00.000Z' },
  ]);
  assert.deepEqual(nextSeen(ids, seen, [], NOW), { [ANA]: '2026-12-01T00:00:00.000Z', [BEN]: NOW });
  assert.deepEqual(nextSeen(ids, seen, [{ accountId: ANA, status: 'closed' }], NOW), { [BEN]: NOW });
  assert.deepEqual(nextSeen(ids, seen, [{ accountId: ANA, status: 'updated' }], NOW), { [ANA]: NOW, [BEN]: NOW });
});

// A new place that stores an account ID must be added to ID_FIELDS, or the weekly report
// would neither report it nor erase it. This reads the source and fails the build if not.
test('every field the source stores an account ID under is on the erasure list', () => {
  const SRC = fileURLToPath(new URL('../src/', import.meta.url));
  const files = (dir) =>
    readdirSync(dir).flatMap((name) => {
      const p = join(dir, name);
      return statSync(p).isDirectory() ? files(p) : /\.js$/.test(name) ? [p] : [];
    });
  const found = new Map();
  for (const p of files(SRC).filter((f) => !relative(SRC, f).startsWith('frontend'))) {
    const s = readFileSync(p, 'utf8');
    for (const m of s.matchAll(/\b(\w+): (?:accountId|by)\b/g)) found.set(m[1], relative(SRC, p).replace(/\\/g, '/'));
  }
  assert.ok(found.size >= 8, `expected to find the stored fields, found ${[...found.keys()].join(', ')}`);
  const missing = [...found].filter(([field]) => !ID_FIELDS.includes(field)).map(([field, file]) => `${field} in ${file}`);
  assert.deepEqual(missing, []);
});

/* ------------------------------------------------------------------ *
 * The weekly job, with storage, Jira and Atlassian's reporting API mocked.
 * ------------------------------------------------------------------ */
const db = new Map();
const issueProps = new Map();
const calls = { reported: [], written: [], searches: [] };
let answer = [];
let reportFails = false;
let truncated = false;
let failSet = null; // a storage key whose write fails
let duringReport = null; // something that happens while Atlassian is answering

mock.module(here('../src/platform/store.js'), {
  namedExports: {
    keys: { privacySeen: () => 'privacy:seen', privacyLast: () => 'privacy:last' },
    get: async (k) => db.get(k),
    set: async (k, v) => { if (failSet === k) throw new Error('storage is busy'); db.set(k, v); },
    del: async (k) => { db.delete(k); },
    listAll: async ({ skip = [] } = {}) => ({
      records: [...db].filter(([k]) => !skip.some((s) => k.startsWith(s))).map(([key, value]) => ({ key, value: structuredClone(value) })),
      truncated,
    }),
    getProjects: async () => ['CLOCK'],
    getPolicy: async () => ({ scopeJql: 'labels in (accessibility, a11y)' }),
  },
});
mock.module(here('../src/platform/jira.js'), {
  namedExports: {
    searchIssues: async (jql, fields, opts) => {
      calls.searches.push({ jql, who: opts.who });
      return [...issueProps].map(([key, clock]) => ({ key, properties: { clock } }));
    },
    readClockProperty: async (key) => issueProps.get(key) || null,
    writeClockProperty: async (key, value) => { calls.written.push(key); issueProps.set(key, value); },
  },
});
mock.module(here('../src/platform/privacy.js'), {
  namedExports: {
    reportAccounts: async (accounts) => {
      if (reportFails) throw new Error('Atlassian did not accept the personal data report (status 403).');
      calls.reported.push(accounts);
      if (duringReport) duringReport();
      return answer;
    },
  },
});
mock.module(here('../src/platform/log.js'), { namedExports: { log: () => {}, logError: () => {} } });

const { runPersonalDataReport } = await import('../src/services/privacy.js');

const fill = () => {
  db.clear();
  issueProps.clear();
  calls.reported.length = 0;
  calls.written.length = 0;
  calls.searches.length = 0;
  truncated = false;
  failSet = null;
  duringReport = null;
  db.set('statement:CLOCK:draft', { status: 'partially', rows: [{ issueKey: 'CLOCK-3', text: 't', signedBy: ANA }, { issueKey: 'CLOCK-6', text: 'u', signedBy: BEN }] });
  db.set('statement:CLOCK:v0001', { n: 1, rows: [{ issueKey: 'CLOCK-3', signedBy: ANA }], publishedBy: BEN });
  db.set('audit:CLOCK:2026-12-08:abc', { at: '2026-12-08', who: ANA, what: 'sign statement row' });
  db.set('debate:CLOCK-3:2026-12-18', { who: ANA, summary: 'cached' });
  db.set('rate:hash:1', 3);
  db.set('llm-usage:2026-12-18', { usd: 0.1, calls: 4 });
  issueProps.set('CLOCK-3', { state: 'confirmed', criterion: '1.3.1', confirmedBy: ANA, extensions: [{ days: 7, by: BEN }] });
  issueProps.set('CLOCK-9', { state: 'confirmed', criterion: '1.4.13', confirmedBy: BEN });
};

test('report: every stored ID is reported once, nothing is erased when no account is closed', async () => {
  fill();
  answer = [];
  reportFails = false;
  const last = await runPersonalDataReport('schedule');
  assert.equal(calls.reported.length, 1);
  assert.deepEqual(calls.reported[0].map((a) => a.accountId).sort(), [BEN, ANA].sort());
  assert.equal(last.reported, 2);
  assert.equal(last.closed, 0);
  assert.equal(last.recordsChanged + last.issuesChanged, 0);
  assert.deepEqual(calls.written, []);
  assert.ok(calls.searches.length >= 1 && calls.searches.every((s) => s.who === 'app'), 'the job reads Jira as the app');
  assert.ok(!/project\s*=/.test(calls.searches[0].jql), 'the first search covers the whole site, not one project');
  assert.deepEqual(Object.keys(db.get('privacy:seen')).sort(), [BEN, ANA].sort());
});

test('report: a closed account is erased from storage and from issue properties, and only that account', async () => {
  fill();
  answer = [{ accountId: ANA, status: 'closed' }];
  reportFails = false;
  const last = await runPersonalDataReport('person');
  assert.equal(last.closed, 1);
  assert.equal(last.trigger, 'person');
  const everything = JSON.stringify([[...db].filter(([k]) => k !== 'privacy:seen'), [...issueProps]]);
  assert.ok(!everything.includes(ANA), 'the closed account ID is gone everywhere');
  assert.ok(everything.includes(BEN), 'the other account is untouched');
  assert.equal(db.get('statement:CLOCK:draft').rows[0].signedBy, CLOSED_ACCOUNT);
  assert.equal(db.get('statement:CLOCK:draft').rows[0].text, 't');
  assert.equal(db.has('debate:CLOCK-3:2026-12-18'), false, 'a cache holding the ID is deleted');
  assert.deepEqual(calls.written, ['CLOCK-3']);
  assert.equal(issueProps.get('CLOCK-3').criterion, '1.3.1');
  assert.deepEqual(Object.keys(db.get('privacy:seen')), [BEN]);
});

test('report: the saved result holds counts only, never an account ID', async () => {
  fill();
  answer = [{ accountId: ANA, status: 'closed' }];
  reportFails = false;
  await runPersonalDataReport('schedule');
  const saved = JSON.stringify(db.get('privacy:last'));
  assert.ok(!saved.includes(ANA) && !saved.includes(BEN));
});

test('report: if Atlassian does not answer, nothing is erased and the error is shown', async () => {
  fill();
  reportFails = true;
  const last = await runPersonalDataReport('schedule');
  assert.equal(last.reported, 0);
  assert.equal(last.closed, 0);
  assert.match(last.errors.join(' '), /did not accept the personal data report/);
  assert.equal(db.get('statement:CLOCK:draft').rows[0].signedBy, ANA);
  assert.equal(db.has('privacy:seen'), false);
});

test('report: a change made while the report runs is kept, not overwritten', async () => {
  fill();
  answer = [{ accountId: ANA, status: 'closed' }];
  reportFails = false;
  // While Atlassian is answering, an admin edits a row and someone extends a date.
  duringReport = () => {
    db.get('statement:CLOCK:draft').rows[1].text = 'edited during the run';
    issueProps.get('CLOCK-3').fixBy = '2027-01-05';
  };
  await runPersonalDataReport('schedule');
  assert.equal(db.get('statement:CLOCK:draft').rows[1].text, 'edited during the run');
  assert.equal(db.get('statement:CLOCK:draft').rows[0].signedBy, CLOSED_ACCOUNT);
  assert.equal(issueProps.get('CLOCK-3').fixBy, '2027-01-05');
  assert.equal(issueProps.get('CLOCK-3').confirmedBy, CLOSED_ACCOUNT);
});

test('report: a published version keeps its sha256 and says when an ID was replaced', async () => {
  fill();
  db.get('statement:CLOCK:v0001').sha256 = 'hash-at-publication';
  answer = [{ accountId: ANA, status: 'closed' }];
  reportFails = false;
  await runPersonalDataReport('schedule');
  const v = db.get('statement:CLOCK:v0001');
  assert.equal(v.sha256, 'hash-at-publication');
  assert.equal(v.rows[0].signedBy, CLOSED_ACCOUNT);
  assert.match(v.personalDataErased.note, /hash at publication/);
  assert.equal(db.get('statement:CLOCK:draft').personalDataErased, undefined, 'only published versions get the note');
});

test('report: one failed write does not stop the rest, and the account is reported again next time', async () => {
  fill();
  answer = [{ accountId: ANA, status: 'closed' }];
  reportFails = false;
  failSet = 'statement:CLOCK:draft';
  const last = await runPersonalDataReport('schedule');
  assert.match(last.errors.join(' '), /could not be removed from one stored record/);
  assert.equal(db.get('statement:CLOCK:draft').rows[0].signedBy, ANA, 'the failed record still holds the ID');
  assert.equal(db.get('statement:CLOCK:v0001').rows[0].signedBy, CLOSED_ACCOUNT, 'later records were still done');
  assert.equal(issueProps.get('CLOCK-3').confirmedBy, CLOSED_ACCOUNT, 'issues were still done');
  assert.ok(db.get('privacy:seen')[ANA], 'the ID is still stored, so it stays on the list to report');
  assert.equal(db.get('privacy:last').at, last.at, 'the result is saved even after a failure');
});

test('report: more records than it can read is shown as an error, not hidden', async () => {
  fill();
  answer = [];
  reportFails = false;
  truncated = true;
  const last = await runPersonalDataReport('schedule');
  assert.match(last.errors.join(' '), /more than 20000 records/);
});
