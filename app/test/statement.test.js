// The "fully conformant" lock: both reasons, in the pure rules and in the service that
// saves and publishes the statement. Run: npm test
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_POLICY } from '../src/domain/policy.js';
import {
  openFailures, unassessedIssues, conformanceOptions, statusRefusal, publishBlockers, publish, syncRows, signRow,
} from '../src/domain/statement.js';
import { conformanceStatus } from '../src/domain/status.js';

const P = structuredClone(DEFAULT_POLICY);
const header = { organisation: 'Larkspur Outfitters (sample)', scope: 'the Larkspur web shop', scopeUrl: 'https://example.com', contact: 'access@example.com' };

const confirmed = (key, over = {}) => ({
  key, summary: `[Sample] ${key}`, resolution: null, labels: ['accessibility'], components: [],
  clock: { state: 'confirmed', criterion: '1.3.1', level: 'A', journey: 'checkout', clockStart: '2026-12-01', fixBy: '2026-12-15' },
  ...over,
});
const fresh = (key, over = {}) => ({ key, summary: `[Sample] ${key}`, resolution: null, labels: ['accessibility'], components: [], clock: null, ...over });

test('lock: a bug on the clock that nobody has assessed locks "Fully conformant"', () => {
  const issues = [fresh('CLOCK-20'), fresh('CLOCK-21', { clock: { state: 'suggested', suggestions: [] } })];
  const pending = unassessedIssues(issues, P);
  assert.deepEqual(pending.map((i) => i.key), ['CLOCK-20', 'CLOCK-21']);
  const o = conformanceOptions([], 'AA', pending);
  assert.equal(o.fully.allowed, false);
  assert.match(o.fully.reason, /2 bugs are on the clock but not assessed yet \(CLOCK-20, CLOCK-21\)/);
  assert.deepEqual(o.fully.pending, ['CLOCK-20', 'CLOCK-21']);
  assert.equal(o.partially.allowed, true);
});

test('lock: assessed, fixed or not-a-failure bugs do not hold the lock', () => {
  const issues = [
    fresh('CLOCK-30', { clock: { state: 'not-a-failure', reason: 'usability only' } }),
    fresh('CLOCK-31', { resolution: 'Fixed' }),
    confirmed('CLOCK-32', { resolution: 'Done' }),
  ];
  assert.deepEqual(unassessedIssues(issues, P), []);
  assert.equal(conformanceOptions(openFailures(issues, P), 'AA', unassessedIssues(issues, P)).fully.allowed, true);
  // Won't Fix is not a fix: an unassessed bug closed that way still holds the lock.
  assert.deepEqual(unassessedIssues([fresh('CLOCK-33', { resolution: "Won't Fix" })], P).map((i) => i.key), ['CLOCK-33']);
});

test('lock: both reasons are listed together, with their issue keys', () => {
  const o = conformanceOptions([confirmed('CLOCK-3')], 'AA', [fresh('CLOCK-40')]);
  assert.equal(o.fully.reasons.length, 2);
  assert.deepEqual(o.fully.failures, ['CLOCK-3']);
  assert.deepEqual(o.fully.pending, ['CLOCK-40']);
});

test('lock: statusRefusal refuses "fully" for either reason and allows the others', () => {
  assert.match(statusRefusal('fully', [], 'AA', [fresh('CLOCK-50')]), /not available: 1 bug is on the clock but not assessed yet/);
  assert.match(statusRefusal('fully', [confirmed('CLOCK-3')], 'AA', []), /not available: 1 confirmed Level A or AA failure/);
  assert.equal(statusRefusal('fully', [], 'AA', []), null);
  assert.equal(statusRefusal('partially', [confirmed('CLOCK-3')], 'AA', [fresh('CLOCK-50')]), null);
  assert.equal(statusRefusal('bogus', [], 'AA', []), 'Choose a conformance status.');
});

test('lock: publishing "fully" is blocked while a bug is unassessed', () => {
  const draft = { header, status: 'fully', rows: [] };
  const pending = [fresh('CLOCK-60')];
  assert.ok(publishBlockers(draft, [], 'AA', null, pending).some((b) => b.includes('not assessed yet')));
  assert.throws(() => publish(draft, [], 'AA', { n: 1, by: 'acc-1', at: 'now', pending }), /not assessed yet/);
  // With nothing open in Jira the claim rests on the assessment alone, so it must be described.
  const unbacked = publishBlockers(draft, [], 'AA', null, []);
  assert.equal(unbacked.length, 1);
  assert.match(unbacked[0], /Fill in "How conformance was assessed" before claiming fully conformant/);
  assert.throws(() => publish(draft, [], 'AA', { n: 1, by: 'acc-1', at: 'now' }), /before claiming fully conformant/);
  const backed = { ...draft, header: { ...header, method: 'External audit by Example Audits, 3 Dec 2026' } };
  assert.deepEqual(publishBlockers(backed, [], 'AA', null, []), []);
  // The other statuses do not need it.
  assert.deepEqual(publishBlockers({ ...draft, status: 'partially' }, [], 'AA', null, []), []);
});

test('lock: the status answer (Overview, Rovo, MCP, API) is not "fully possible" while a bug is unassessed', () => {
  const s = conformanceStatus({ issues: [fresh('CLOCK-70')], policy: P, published: null, today: '2026-12-18' });
  assert.equal(s.openConfirmedFailures, 0);
  assert.equal(s.notAssessed, 1);
  assert.equal(s.fullyConformantPossible, false);
  const clear = conformanceStatus({ issues: [fresh('CLOCK-71', { clock: { state: 'not-a-failure' } })], policy: P, published: null, today: '2026-12-18' });
  assert.equal(clear.fullyConformantPossible, true);
});

// ------------------------------------------------------------------ service, with Jira and storage mocked
const here = (p) => new URL(p, import.meta.url).href;
const store = new Map();
let jiraIssues = [];
mock.module(here('../src/platform/jira.js'), {
  namedExports: {
    searchIssues: async () => jiraIssues,
    getIssue: async () => ({}), writeFixBy: async () => {}, writeClockProperty: async () => {}, readClockProperty: async () => null,
    addComment: async () => {}, canEditIssue: async () => true, canAdministerProject: async () => true, canAdministerJira: async () => true, getUsers: async () => [],
    createIssue: async () => ({}), getProject: async () => ({ issueTypes: [] }), readAsUser: (fn) => fn(),
  },
});
mock.module(here('../src/platform/store.js'), {
  namedExports: {
    keys: { draft: (p) => `draft:${p}`, latest: (p) => `latest:${p}`, version: (p, n) => `v:${p}:${n}` },
    get: async (k) => store.get(k), set: async (k, v) => { store.set(k, v); }, list: async () => [],
    getPolicy: async () => structuredClone(DEFAULT_POLICY), rememberProject: async () => {}, audit: async () => {},
    getBudget: async () => ({ enabled: false }),
    aiAvailable: () => true,
  },
});
mock.module(here('../src/platform/llm.js'), { namedExports: { budgetedChat: async () => { throw new Error('no AI in tests'); }, spentToday: async () => ({ usd: 0 }) } });
mock.module(here('../src/platform/log.js'), { namedExports: { log: () => {}, logError: () => {} } });
mock.module('@forge/events', { namedExports: { Queue: class { async push() {} } } });

const raw = (i) => ({ key: i.key, id: i.key, fields: { summary: i.summary, labels: i.labels, components: [], resolution: i.resolution ? { name: i.resolution } : null, project: { key: 'CLOCK' } }, properties: { clock: i.clock } });

test('service: saveHeader refuses "fully" while a bug is unassessed or a failure is open, and saves otherwise', async () => {
  const { saveHeader } = await import('../src/services/clock.js');
  store.clear();
  jiraIssues = [raw(fresh('CLOCK-80'))];
  await assert.rejects(saveHeader('CLOCK', header, 'fully', 'acc-1'), /not assessed yet \(CLOCK-80\)/);
  assert.equal(store.get('draft:CLOCK'), undefined, 'nothing is written when the lock refuses');

  jiraIssues = [raw(confirmed('CLOCK-3'))];
  await assert.rejects(saveHeader('CLOCK', header, 'fully', 'acc-1'), /confirmed Level A or AA failure is still open in Jira \(CLOCK-3\)/);

  await saveHeader('CLOCK', header, 'partially', 'acc-1');
  assert.equal(store.get('draft:CLOCK').status, 'partially');

  jiraIssues = [raw(fresh('CLOCK-81', { clock: { state: 'not-a-failure' } }))];
  await saveHeader('CLOCK', header, 'fully', 'acc-1');
  assert.equal(store.get('draft:CLOCK').status, 'fully');
});

test('service: publishStatement refuses "fully" while a bug is unassessed', async () => {
  const { publishStatement } = await import('../src/services/clock.js');
  store.clear();
  store.set('draft:CLOCK', { header, status: 'fully', rows: [] });
  jiraIssues = [raw(fresh('CLOCK-90'))];
  await assert.rejects(publishStatement('CLOCK', 'acc-1'), /not assessed yet/);
  // With a signed row for the open failure and "partially", it publishes.
  const f = [confirmed('CLOCK-3')];
  jiraIssues = f.map(raw);
  store.set('draft:CLOCK', { header, status: 'partially', rows: syncRows(f, []).rows.map((r) => signRow(r, 'acc-1', 'now')) });
  const out = await publishStatement('CLOCK', 'acc-1');
  assert.equal(out.n, 1);
});
