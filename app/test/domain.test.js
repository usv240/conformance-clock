// Unit tests for the pure rules in src/domain. Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { addDays, daysBetween, isDate, dateInZone, formatDate } from '../src/domain/dates.js';
import { DEFAULT_POLICY, validatePolicy, journeyFor, fixBy, recomputePlan, clockStartFor } from '../src/domain/policy.js';
import {
  isFixed, isOpenFailure, openFailures, conformanceOptions, syncRows, editRowText, signRow, isSigned,
  publishBlockers, publish, staleness, diffVersions,
} from '../src/domain/statement.js';
import { renderHtml, renderMarkdown, escapeHtml, publicVersion } from '../src/domain/statementHtml.js';
import { parseSuggestions, SUGGESTABLE, buildMessages, responseText } from '../src/domain/suggest.js';
import { parseArgument, parseSummary, pickContenders, isComplete, partialField } from '../src/domain/debate.js';
import { parseCsv, readAudit } from '../src/domain/csv.js';
import { pickBugType } from '../src/domain/issueType.js';
import { conformanceStatus } from '../src/domain/status.js';
import { thresholdFor, commentsToPost, MAX_COMMENTS_PER_RUN } from '../src/domain/sweep.js';
import { sampleCsv } from '../src/seed/presets.js';
import { WCAG22, withinTarget } from '../src/domain/wcag.js';

const P = structuredClone(DEFAULT_POLICY);

const issue = (key, over = {}) => ({
  key,
  summary: `[Sample] Issue ${key}`,
  resolution: null,
  labels: ['accessibility'],
  components: [],
  ...over,
  clock: { state: 'confirmed', criterion: '1.3.1', level: 'A', journey: 'checkout', clockStart: '2026-12-01', fixBy: '2026-12-15', ...(over.clock || {}) },
});

const header = { organisation: 'Larkspur Outfitters (sample)', scope: 'the Larkspur web shop', scopeUrl: 'https://example.com', contact: 'access@example.com' };

// ---------------------------------------------------------------- dates
test('dates: add, between, validity, leap year, zones, formatting', () => {
  assert.equal(addDays('2026-12-08', 14), '2026-12-22');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(addDays('2026-03-20', 14), '2026-04-03');
  assert.equal(daysBetween('2026-12-08', '2026-12-22'), 14);
  assert.equal(daysBetween('2026-12-22', '2026-12-08'), -14);
  assert.equal(isDate('2026-02-30'), false);
  assert.equal(isDate('2026-02-28'), true);
  assert.equal(dateInZone('2026-12-08T03:00:00.000+0000', 'America/New_York'), '2026-12-07');
  assert.equal(dateInZone('2026-12-08T03:00:00.000+0000', 'UTC'), '2026-12-08');
  assert.equal(formatDate('2026-12-22'), '22 Dec 2026');
  assert.throws(() => addDays('nope', 1));
});

// ---------------------------------------------------------------- policy
test('policy: default is valid; bad values are reported', () => {
  assert.deepEqual(validatePolicy(P), []);
  const bad = structuredClone(P);
  bad.days.critical.A = 0;
  bad.target = 'B';
  bad.journeys.push({ key: 'checkout', name: '', tier: 'top' });
  const errs = validatePolicy(bad);
  assert.ok(errs.some((e) => e.includes('Target level')));
  assert.ok(errs.some((e) => e.includes('Days for A on a critical')));
  assert.ok(errs.some((e) => e.includes('used twice')));
  assert.ok(errs.some((e) => e.includes('needs a tier')));
});

test('policy: journey from explicit choice, then journey label, then configured label or component', () => {
  assert.equal(journeyFor({ labels: [] }, P, 'search').key, 'search');
  assert.equal(journeyFor({ labels: ['journey-checkout'] }, P).key, 'checkout');
  const p = structuredClone(P);
  p.journeys[0].components = ['Login'];
  assert.equal(journeyFor({ labels: [], components: [{ name: 'login' }] }, p).key, 'sign-in');
  assert.equal(journeyFor({ labels: ['unrelated'] }, P).tier, 'other');
});

test('policy: fix-by dates by level and tier, with extension and AAA', () => {
  assert.equal(fixBy({ clockStart: '2026-12-08', level: 'A', tier: 'critical', policy: P }).fixBy, '2026-12-22');
  assert.equal(fixBy({ clockStart: '2026-12-08', level: 'AA', tier: 'critical', policy: P }).fixBy, '2027-01-07');
  assert.equal(fixBy({ clockStart: '2026-12-08', level: 'AA', tier: 'other', policy: P }).fixBy, '2027-02-06');
  const ext = fixBy({ clockStart: '2026-12-08', level: 'A', tier: 'critical', policy: P, extension: { days: 7, reason: 'vendor fix' } });
  assert.equal(ext.fixBy, '2026-12-29');
  assert.match(ext.reason, /7-day extension \(vendor fix\)/);
  assert.equal(fixBy({ clockStart: '2026-12-08', level: 'AAA', tier: 'critical', policy: P }).fixBy, null);
});

test('policy: recompute plan lists only changed confirmed dates', () => {
  const p2 = structuredClone(P);
  p2.version = 2;
  p2.days.critical.A = 7;
  const issues = [
    issue('CLOCK-1', { clock: { clockStart: '2026-12-08', fixBy: '2026-12-22' } }),
    issue('CLOCK-2', { clock: { state: 'suggested' } }),
    issue('CLOCK-3', { clock: { level: 'AA', journey: 'search', clockStart: '2026-12-08', fixBy: '2027-02-06' } }),
  ];
  assert.deepEqual(recomputePlan(issues, p2), [{ key: 'CLOCK-1', from: '2026-12-22', to: '2026-12-15' }]);
});

// ---------------------------------------------------------------- statement: open failures and the lock
test('statement: Won\'t Fix stays open; Fixed and Done close; unconfirmed never counts', () => {
  const F = P.fixedResolutions;
  assert.equal(isOpenFailure(issue('A', { resolution: "Won't Fix" }), F), true);
  assert.equal(isOpenFailure(issue('A', { resolution: 'Fixed' }), F), false);
  assert.equal(isOpenFailure(issue('A', { resolution: 'Done' }), F), false);
  assert.equal(isOpenFailure(issue('A', { clock: { state: 'suggested' } }), F), false);
  assert.equal(isOpenFailure(issue('A', { clock: { state: 'not-a-failure' } }), F), false);
});

test('statement: target level filter (AAA failures do not block an AA statement)', () => {
  const list = [issue('A'), issue('B', { clock: { level: 'AAA', criterion: '1.4.6' } })];
  assert.deepEqual(openFailures(list, P).map((i) => i.key), ['A']);
  assert.equal(withinTarget('AA', 'A'), false);
});

test('statement: Fully is locked by one open A or AA failure, with the reason', () => {
  const locked = conformanceOptions([issue('CLOCK-7')], 'AA');
  assert.equal(locked.fully.allowed, false);
  assert.match(locked.fully.reason, /1 confirmed Level A or AA failure is still open in Jira \(CLOCK-7\)/);
  assert.equal(conformanceOptions([], 'AA').fully.allowed, true);
});

// ---------------------------------------------------------------- statement: rows and signatures
test('statement: rows follow Jira; criterion or date change clears the signature', () => {
  const f1 = issue('CLOCK-1');
  const { rows, added } = syncRows([f1], []);
  assert.deepEqual(added, ['CLOCK-1']);
  const signed = signRow(rows[0], 'acc-1', '2026-12-08T10:00:00Z');
  assert.equal(isSigned(signed), true);

  const moved = issue('CLOCK-1', { clock: { fixBy: '2026-12-29' } });
  const after = syncRows([moved], [signed]);
  assert.deepEqual(after.changed, ['CLOCK-1']);
  assert.equal(isSigned(after.rows[0]), false);

  const fixedNow = syncRows([], [signed]);
  assert.deepEqual(fixedNow.removed, ['CLOCK-1']);
  assert.equal(fixedNow.rows.length, 0);
});

test('statement: editing signed text clears the signature', () => {
  const [row] = syncRows([issue('CLOCK-1')], []).rows;
  const signed = signRow(row, 'acc-1', 'now');
  assert.equal(isSigned(editRowText(signed, 'New words.')), false);
  assert.equal(isSigned(editRowText(signed, signed.text)), true);
});

test('statement: publish blockers and a frozen, hashed version', () => {
  const f = [issue('CLOCK-1')];
  const draft = { header, status: 'fully', rows: syncRows(f, []).rows };
  const blockers = publishBlockers(draft, f, 'AA');
  assert.ok(blockers.some((b) => b.includes('"Fully conformant" is not available')));
  assert.ok(blockers.some((b) => b.includes('needs sign-off')));
  assert.throws(() => publish(draft, f, 'AA', { n: 1, by: 'acc-1', at: '2026-12-08T10:00:00Z' }), /Cannot publish/);

  const ready = { header, status: 'partially', rows: draft.rows.map((r) => signRow(r, 'acc-1', 'now')) };
  assert.deepEqual(publishBlockers(ready, f, 'AA'), []);
  const v1 = publish(ready, f, 'AA', { n: 1, by: 'acc-1', at: '2026-12-08T10:00:00Z' });
  assert.equal(v1.n, 1);
  assert.match(v1.sha256, /^[0-9a-f]{64}$/);

  const missingRow = { ...ready, rows: [] };
  assert.ok(publishBlockers(missingRow, f, 'AA').some((b) => b.includes('no row')));
  // The message names the field as the screen labels it, not by its internal key.
  assert.deepEqual(publishBlockers({ ...ready, header: { ...header, contact: '' } }, f, 'AA'), ['Fill in "How people report a problem" in the statement details.']);

  // Publishing the same claim again is refused; a reworded row makes it publishable again.
  assert.deepEqual(publishBlockers(ready, f, 'AA', v1), ['Nothing has changed since version 1.']);
  assert.throws(() => publish(ready, f, 'AA', { n: 2, by: 'acc-1', at: 'later', latest: v1 }), /Nothing has changed/);
  const reworded = { ...ready, rows: ready.rows.map((r) => signRow(editRowText(r, `${r.text} Fix in progress.`), 'acc-1', 'now')) };
  assert.deepEqual(publishBlockers(reworded, f, 'AA', v1), []);
  // The published version is frozen: changing the draft afterwards does not change v1.
  const before = JSON.stringify(v1);
  reworded.rows[0].text = 'changed after publishing';
  assert.equal(JSON.stringify(v1), before);
});

test('statement: staleness finds new failures, fixed rows, passed dates and a broken Fully claim', () => {
  const v = { n: 3, status: 'partially', rows: [{ issueKey: 'CLOCK-1', fixBy: '2026-12-10' }, { issueKey: 'CLOCK-2', fixBy: '2027-01-01' }] };
  const open = [issue('CLOCK-1'), issue('CLOCK-9')];
  const types = staleness(v, open, '2026-12-12').map((r) => `${r.type}:${r.issueKey}`);
  assert.deepEqual(types.sort(), ['date-passed:CLOCK-1', 'fixed:CLOCK-2', 'new-failure:CLOCK-9']);
  const fully = staleness({ n: 1, status: 'fully', rows: [] }, open, '2026-12-12');
  assert.ok(fully.some((r) => r.type === 'claim-broken'));
  assert.deepEqual(staleness(null, open, '2026-12-12'), []);
  // A row already overdue when the version was published is not a new reason:
  // the public page says the date has passed, and republishing would change nothing.
  const late = { ...v, publishedAt: '2026-12-11T09:00:00.000Z' };
  assert.ok(!staleness(late, open, '2026-12-12').some((r) => r.type === 'date-passed'));
  const early = { ...v, publishedAt: '2026-12-01T09:00:00.000Z' };
  assert.ok(staleness(early, open, '2026-12-12').some((r) => r.type === 'date-passed' && r.issueKey === 'CLOCK-1'));
});

test('statement: version diff', () => {
  const a = { status: 'partially', rows: [{ issueKey: 'X', text: 'a', criterion: '1.1.1', fixBy: '2026-12-01' }] };
  const b = { status: 'partially', rows: [{ issueKey: 'X', text: 'b', criterion: '1.1.1', fixBy: '2026-12-01' }, { issueKey: 'Y', text: 'c', criterion: '1.1.1', fixBy: null }] };
  assert.deepEqual(diffVersions(a, b), { added: ['Y'], removed: [], changed: ['X'], statusChanged: false });
});

// ---------------------------------------------------------------- rendering
test('render: HTML escapes user text, drops unsafe links, has lang and headings', () => {
  const v = {
    n: 2, target: 'AA', status: 'partially', publishedAt: '2026-12-08T10:00:00Z',
    header: { ...header, scope: '<script>x</script>', scopeUrl: 'javascript:alert(1)' },
    rows: [{ issueKey: 'CLOCK-1', criterion: '1.3.1', level: 'A', fixBy: '2026-12-22', text: 'Expiry "fields" & <b>', signedBy: 'acc-1' }],
  };
  const html = renderHtml(v, { 'acc-1': 'Sam Rivera' });
  assert.ok(html.includes('<html lang="en">'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('javascript:'));
  assert.ok(html.includes('Expiry &quot;fields&quot; &amp; &lt;b&gt;'));
  assert.ok(html.includes('We plan to fix this by 22 Dec 2026'));
  assert.ok(!html.includes('Sam Rivera'), 'a public page never names the signer');
  assert.ok(html.includes('is partially conformant with'));
  const md = renderMarkdown(v, { 'acc-1': 'Sam Rivera' });
  assert.ok(md.startsWith('# Accessibility statement'));
  assert.equal(escapeHtml(`<a href="x">'`), '&lt;a href=&quot;x&quot;&gt;&#39;');
});

// Found in the published v1 export on 8 Dec: each row repeated its criterion, and a method
// without a closing full stop ran into the sign-off sentence.
test('render: a row names its criterion once, and the method sentence is closed', () => {
  const v = {
    n: 1, target: 'AA', status: 'partially', publishedAt: '2026-12-08T10:00:00Z',
    header: { ...header, method: 'Self-assessment, tracked in Jira with Conformance Clock' },
    rows: [
      { issueKey: 'CLOCK-3', criterion: '1.3.1', level: 'A', fixBy: '2026-12-22', signedBy: 'acc-1',
        text: 'Checkout: expiry boxes are unlabeled. This fails WCAG 1.3.1 Info and Relationships.' },
      { issueKey: 'CLOCK-9', criterion: '1.4.13', level: 'AA', fixBy: '2027-02-06', signedBy: 'acc-1',
        text: 'Product page: the hover card cannot be dismissed' },
    ],
  };
  for (const out of [renderMarkdown(v, { 'acc-1': 'Sam Rivera' }), renderHtml(v, { 'acc-1': 'Sam Rivera' })]) {
    assert.equal(out.split('WCAG 1.3.1').length - 1, 1, 'criterion 1.3.1 repeated');
    assert.ok(out.includes('Level A. We plan to fix this by 22 Dec 2026.'));
    // A reworded row that does not name its criterion still gets it written out.
    assert.ok(out.includes('dismissed. WCAG 1.4.13 Content on Hover or Focus (Level AA).') || out.includes('dismissed.</p>'));
    assert.ok(out.includes('WCAG 1.4.13 Content on Hover or Focus (Level AA). We plan to fix this by 6 Feb 2027.'));
    assert.ok(out.includes('Conformance Clock. Each listed issue was reviewed and signed off by a named member of the team'));
  }
});

// Found by an AI judge round on 19 Dec: the public page said "signed off by" and the signer's
// real name. Public outputs (HTML, Markdown and the API's JSON) must hold no name or account ID.
test('render: public HTML, Markdown and JSON name no person and carry no account ID', () => {
  const v = {
    n: 3, target: 'AA', status: 'partially', publishedAt: '2026-12-08T10:00:00Z', header,
    publishedBy: 'acc-pub-9', sha256: 'abc',
    rows: [
      { issueKey: 'CLOCK-3', criterion: '1.3.1', level: 'A', fixBy: '2026-12-22', text: 't', signedBy: 'acc-1', signedAt: '2026-12-08T09:00:00Z' },
      { issueKey: 'CLOCK-9', criterion: '1.4.13', level: 'AA', fixBy: null, text: 'u', signedBy: 'acc-2', signedAt: '2026-12-08T09:30:00Z' },
    ],
  };
  // Names passed by an old caller are ignored, not printed.
  for (const out of [renderHtml(v, { 'acc-1': 'Sam Rivera' }), renderMarkdown(v, { 'acc-1': 'Sam Rivera' })]) {
    assert.ok(!out.includes('Sam Rivera'));
    assert.ok(!out.includes('acc-1') && !out.includes('acc-2') && !out.includes('acc-pub-9'));
    assert.ok(out.includes('signed off by a named member of the team'));
  }
  const json = JSON.stringify(publicVersion(v));
  assert.ok(!json.includes('acc-1') && !json.includes('acc-2') && !json.includes('acc-pub-9'));
  assert.ok(!/signedBy|publishedBy/.test(json));
  assert.deepEqual(publicVersion(v).rows.map((r) => r.signedOff), [true, true]);
  // The stored version is not changed by making a public copy.
  assert.equal(v.rows[0].signedBy, 'acc-1');
  // With no rows there is nothing signed, so no sign-off sentence.
  assert.ok(!renderMarkdown({ ...v, rows: [] }).includes('signed off'));
});

test('render: no em dashes or emojis in rendered public text', () => {
  const v = { n: 1, target: 'AA', status: 'fully', publishedAt: '2026-12-08T10:00:00Z', header, rows: [] };
  for (const out of [renderHtml(v), renderMarkdown(v)]) {
    assert.ok(!out.includes('—'), 'em dash found');
    assert.ok(!/\p{Extended_Pictographic}/u.test(out), 'emoji found');
  }
});

// ---------------------------------------------------------------- suggestions and debate
test('suggest: parser keeps real criteria, dedupes, caps at 3, handles junk', () => {
  const text = 'Sure: {"suggestions":[{"sc":"1.4.3","why":"low contrast"},{"sc":"9.9.9"},{"sc":"1.4.3"},{"sc":"1.4.11"},{"sc":"4.1.2"},{"sc":"1.1.1"}]}';
  assert.deepEqual(parseSuggestions(text).map((s) => s.sc), ['1.4.3', '1.4.11', '4.1.2']);
  assert.equal(parseSuggestions('{"suggestions":[{"sc":"4.1.1"}]}')[0].obsolete, true);
  assert.deepEqual(parseSuggestions('not json'), []);
  assert.deepEqual(parseSuggestions('{"suggestions":[{"sc":"1.1.1","why":"cut off'), []);
  assert.equal(SUGGESTABLE.some(([, c]) => c.level === 'AAA'), false);
  assert.equal(buildMessages('t', 'b')[0].role, 'system');
  assert.equal(responseText({ choices: [{ message: { content: [{ type: 'text', text: 'hi' }] } }] }), 'hi');
});

test('debate: contenders, argument and summary parsing', () => {
  assert.deepEqual(pickContenders([{ sc: '1.3.1' }, { sc: '4.1.2' }]), ['1.3.1', '4.1.2']);
  assert.equal(pickContenders([{ sc: '1.3.1' }]), null);
  assert.deepEqual(parseArgument('{"argument":"x","strength":"strong"}'), { argument: 'x', strength: 'strong' });
  assert.deepEqual(parseArgument('garbage'), { argument: '', strength: null, missing: true });
  // An unknown strength word is dropped rather than turned into a verdict.
  assert.deepEqual(parseArgument('{"argument":"x","strength":"certain"}'), { argument: 'x', strength: null });
  assert.equal(parseSummary('{"summary":"They differ on the role."}'), 'They differ on the role.');
});

test('debate: a reply cut off at the token cap is marked missing, never "weak"', () => {
  // The shape of the live failure on 19 Dec: the model stopped mid-string at the output cap.
  const cut = '{"argument":"The report says card errors are shown only as a red border, which relies on colour alone to convey';
  const side = parseArgument(cut);
  assert.equal(side.missing, true);
  assert.equal(side.strength, null);
  assert.equal(side.argument, '');
  // A cut-off summary with no complete sentence yields nothing.
  assert.equal(parseSummary('{"summary":"Both sides agree the border is red but differ on'), '');
  // A cut-off summary keeps its complete sentences only.
  assert.equal(
    parseSummary('{"summary":"Both sides agree the only cue is a red border. They differ on whether text is required, which the'),
    'Both sides agree the only cue is a red border.',
  );
  // Prose before the JSON (the second live failure on 19 Dec) does not hide a whole reply.
  assert.equal(
    parseSummary('Let me compare the two arguments first.\n\n{"summary":"They differ on whether \\"announced\\" text is required."}'),
    'They differ on whether "announced" text is required.',
  );
  // A field name inside prose with no opening quote after it is not mistaken for the field.
  assert.equal(partialField('no json here', 'summary'), '');
  // Complete only when both sides and the summary came back; only then is it cached.
  const ok = parseArgument('{"argument":"x","strength":"moderate"}');
  assert.equal(isComplete(ok, ok, 'They differ.'), true);
  assert.equal(isComplete(ok, side, 'They differ.'), false);
  assert.equal(isComplete(ok, ok, ''), false);
});

// ---------------------------------------------------------------- CSV import
test('csv: quotes, commas and newlines; validation per row', () => {
  assert.deepEqual(parseCsv('a,b\n"x, y","he said ""hi""\nthen"\n'), [['a', 'b'], ['x, y', 'he said "hi"\nthen']]);
  const csv = 'Summary,Criterion,Journey,Extra\nCard fields unlabeled,1.3.1,checkout,z\n,9.9.9,moon,\nLow contrast,SC 1.4.3,,\n';
  const { rows, errors } = readAudit(csv, P.journeys.map((j) => j.key));
  assert.ok(errors[0].includes('Ignored columns: extra'));
  assert.equal(rows[0].criterion, '1.3.1');
  assert.equal(rows[0].journey, 'checkout');
  assert.deepEqual(rows[1].problems.length, 3);
  assert.equal(rows[2].criterion, '1.4.3');
  assert.ok(readAudit('criterion\n1.1.1').errors[0].includes('summary'));
});

// ---------------------------------------------------------------- status tool
test('status: journey filter, overdue, due soon, lock and statement review', () => {
  const issues = [
    issue('CLOCK-1', { clock: { journey: 'checkout', fixBy: '2026-12-10' } }),
    issue('CLOCK-2', { clock: { journey: 'checkout', fixBy: '2026-12-15', criterion: '1.4.3', level: 'AA' } }),
    issue('CLOCK-3', { clock: { journey: 'search', fixBy: '2027-02-01' } }),
    issue('CLOCK-4', { resolution: 'Fixed', clock: { journey: 'checkout' } }),
  ];
  const published = { n: 1, status: 'partially', publishedAt: 'x', rows: [{ issueKey: 'CLOCK-1', fixBy: '2026-12-10' }] };
  const s = conformanceStatus({ issues, policy: P, published, today: '2026-12-12', journey: 'Checkout' });
  assert.equal(s.journey, 'checkout');
  assert.equal(s.openConfirmedFailures, 2);
  assert.equal(s.overdue, 1);
  assert.equal(s.dueWithin7Days, 1);
  assert.equal(s.fullyConformantPossible, false);
  assert.equal(s.failures[0].key, 'CLOCK-1');
  assert.equal(s.statement.needsReview, true);
  assert.equal(conformanceStatus({ issues: [], policy: P, published: null, today: '2026-12-12' }).fullyConformantPossible, true);
});

// ---------------------------------------------------------------- sweep
test('sweep: thresholds and one comment per threshold', () => {
  assert.equal(thresholdFor('2026-12-20', '2026-12-12'), null);
  assert.equal(thresholdFor('2026-12-19', '2026-12-12'), 'due7');
  assert.equal(thresholdFor('2026-12-12', '2026-12-12'), 'due0');
  assert.equal(thresholdFor('2026-12-11', '2026-12-12'), 'overdue');
  assert.equal(thresholdFor(null, '2026-12-12'), null);
  const list = [
    issue('A', { clock: { fixBy: '2026-12-15' } }),
    issue('B', { clock: { fixBy: '2026-12-10', comments: { overdue: 'x' } } }),
    issue('C', { clock: { fixBy: '2026-12-11' } }),
  ];
  const out = commentsToPost(list, '2026-12-12');
  // Most urgent first, so a capped run posts the overdue reminders before the early warnings.
  assert.deepEqual(out.map((c) => `${c.key}:${c.threshold}`), ['C:overdue', 'A:due7']);
  assert.match(out[0].text, /1 day ago/);
  assert.match(out[1].text, /3 days left/);
});

test('sweep: one run is capped, so confirming an old backlog cannot flood a team', () => {
  const many = Array.from({ length: MAX_COMMENTS_PER_RUN + 15 }, (_, n) => issue(`OLD-${n}`, { clock: { fixBy: '2026-11-01' } }));
  const due = commentsToPost([issue('SOON', { clock: { fixBy: '2026-12-15' } }), ...many], '2026-12-12');
  assert.equal(due.length, MAX_COMMENTS_PER_RUN + 16);
  const firstRun = due.slice(0, MAX_COMMENTS_PER_RUN);
  assert.ok(firstRun.every((c) => c.threshold === 'overdue'), 'the capped run takes overdue reminders first');
  assert.equal(MAX_COMMENTS_PER_RUN, 20);
});

// ---------------------------------------------------------------- what counts as fixed
test('fixed: the resolution decides; a Done status counts only when no resolution is set', () => {
  const fixed = ['Fixed', 'Done'];
  assert.equal(isFixed({ resolution: 'Fixed', status: 'Closed', statusCategory: 'done' }, fixed), true);
  assert.equal(isFixed({ resolution: "Won't Fix", status: 'Done', statusCategory: 'done' }, fixed), false);
  // A workflow that never sets a resolution: the default "Done" status counts as fixed.
  assert.equal(isFixed({ resolution: null, status: 'Done', statusCategory: 'done' }, fixed), true);
  assert.equal(isFixed({ resolution: null, status: 'done', statusCategory: 'done' }, fixed), true);
  // A status such as "Won't do" is in the Done category but is not a fix; neither is "In Progress".
  assert.equal(isFixed({ resolution: null, status: "Won't do", statusCategory: 'done' }, fixed), false);
  assert.equal(isFixed({ resolution: null, status: 'Done', statusCategory: 'indeterminate' }, fixed), false);
  assert.equal(isFixed({ resolution: null, status: 'To Do', statusCategory: 'new' }, fixed), false);
  // The lock follows: a confirmed bug moved to Done with no resolution no longer holds it.
  const done = issue('CLOCK-1', { resolution: null, status: 'Done', statusCategory: 'done' });
  assert.deepEqual(openFailures([done], P), []);
  assert.equal(openFailures([issue('CLOCK-2', { resolution: null, status: "Won't do", statusCategory: 'done' })], P).length, 1);
});

// ---------------------------------------------------------------- when the clock starts
test('clock start: raised or found by the audit by default, confirmed when the policy says so', () => {
  const today = '2026-12-18';
  assert.deepEqual(clockStartFor({ created: '2026-12-10', today, policy: P }), { date: '2026-12-10', from: 'raised' });
  // An imported audit found it earlier than the Jira issue was created: the team knew then.
  assert.deepEqual(clockStartFor({ created: '2026-12-18', foundOn: '2026-11-28', today, policy: P }), { date: '2026-11-28', from: 'found' });
  // A found-on date after the issue was created, or one that is not a date, is ignored.
  assert.deepEqual(clockStartFor({ created: '2026-12-10', foundOn: '2026-12-15', today, policy: P }), { date: '2026-12-10', from: 'raised' });
  assert.deepEqual(clockStartFor({ created: '2026-12-10', foundOn: '28/11/2026', today, policy: P }), { date: '2026-12-10', from: 'raised' });
  // Taking on an old backlog: the clock starts on the day of confirmation, whatever the audit said.
  const late = { ...P, clockStartsAt: 'confirmed' };
  assert.deepEqual(clockStartFor({ created: '2024-03-01', foundOn: '2024-02-01', today, policy: late }), { date: today, from: 'confirmed' });
  // A policy saved before the setting existed keeps the raised rule.
  const old = { ...P }; delete old.clockStartsAt;
  assert.equal(clockStartFor({ created: '2026-12-10', today, policy: old }).from, 'raised');
  assert.deepEqual(validatePolicy(old), []);
  assert.deepEqual(validatePolicy(late), []);
  assert.equal(validatePolicy({ ...P, clockStartsAt: 'whenever' }).length, 1);
  // The reason beside the date says where the count started.
  const r = fixBy({ clockStart: '2026-11-28', clockFrom: 'found', level: 'A', tier: 'critical', policy: P });
  assert.equal(r.fixBy, '2026-12-12');
  assert.match(r.reason, /counted from 2026-11-28 \(the day the audit found it\)$/);
});

test('import: found_on starts the clock; a bad or future date is reported and ignored', () => {
  const csv = 'summary,found_on\n"Menu cannot be skipped",2026-11-28\n"No label",28/11/2026\n"Carousel",2027-01-05\n"No date",\n';
  const { rows, errors } = readAudit(csv, [], '2026-12-18');
  assert.deepEqual(errors, []);
  assert.deepEqual(rows.map((r) => r.foundOn), ['2026-11-28', '', '', '']);
  assert.match(rows[1].problems[0], /is not a date like 2026-11-28/);
  assert.match(rows[2].problems[0], /is in the future/);
  assert.deepEqual(rows[3].problems, []);
  // A file without the column still imports, with no found-on date.
  assert.equal(readAudit('summary\n"x"\n', [], '2026-12-18').rows[0].foundOn, '');
});

test('sample audit: found-on dates are relative to today, so the clock is already running', () => {
  const { rows, errors } = readAudit(sampleCsv('2026-12-18'), P.journeys.map((j) => j.key), '2026-12-18');
  assert.deepEqual(errors, []);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map((r) => r.foundOn), ['2026-11-28', '2026-12-08', '2026-12-08', '2026-12-15', '']);
  assert.ok(rows.every((r) => r.problems.length === 0));
});

// ---------------------------------------------------------------- WCAG table
test('wcag: table has the WCAG 2.2 criteria with text and levels', () => {
  assert.equal(WCAG22['2.4.11'].level, 'AA');
  assert.equal(WCAG22['4.1.1'].obsolete, true);
  assert.ok(WCAG22['1.4.3'].text.includes('4.5:1'));
  assert.ok(Object.keys(WCAG22).length >= 86);
});

// ---------------------------------------------------------------- LLM budget
import { DEFAULT_BUDGET, checkBudget, estimateInputTokens, costUsd, worstCaseUsd } from '../src/domain/budget.js';

test('budget: dollar pricing, off by default, $1 daily cap enforced before the call', () => {
  // Haiku 5.5, 5 credits per million: 1M input = $0.50, 1M output = $2.50.
  assert.equal(costUsd(1e6, 0, 5), 0.5);
  assert.equal(costUsd(0, 1e6, 5), 2.5);
  const msgs = [{ content: [{ text: 'x'.repeat(8000) }] }];
  assert.equal(estimateInputTokens(msgs), 2000);
  const w = worstCaseUsd(msgs, 800, 5); // 2000 in + 800 out
  assert.ok(Math.abs(w - 0.003) < 1e-9);
  assert.equal(DEFAULT_BUDGET.dailyCapUsd, 1);
  assert.equal(checkBudget({ budget: DEFAULT_BUDGET, spentTodayUsd: 0, worstCaseUsd: w }).code, 'AI_OFF');
  const on = { ...DEFAULT_BUDGET, enabled: true };
  assert.equal(checkBudget({ budget: on, spentTodayUsd: 0.5, worstCaseUsd: w }).ok, true);
  const r = checkBudget({ budget: on, spentTodayUsd: 0.999, worstCaseUsd: w });
  assert.equal(r.code, 'BUDGET_REACHED');
  assert.match(r.message, /\$1\.00 of \$1\.00/);
});

test('sample bugs and imports use Bug, then Task, never an Epic or a sub-task', () => {
  const epic = { id: '1', name: 'Epic', hierarchyLevel: 1, subtask: false };
  const sub = { id: '2', name: 'Subtask', hierarchyLevel: -1, subtask: true };
  const task = { id: '3', name: 'Task', hierarchyLevel: 0, subtask: false };
  const bug = { id: '4', name: 'Bug', hierarchyLevel: 0, subtask: false };
  const story = { id: '5', name: 'Story', hierarchyLevel: 0, subtask: false };
  assert.equal(pickBugType([epic, sub, task, bug]).id, '4');
  assert.equal(pickBugType([epic, sub, story, task]).id, '3');
  assert.equal(pickBugType([epic, sub, story]).id, '5');
  assert.equal(pickBugType([epic, sub]), null);
  assert.equal(pickBugType([{ id: '6', name: 'Bug', subtask: false }]).id, '6');
});

test('render: a fix-by date before today reads as passed, not as a plan', () => {
  const v = {
    n: 1, target: 'AA', status: 'partially', publishedAt: '2026-12-08T10:00:00Z', header,
    rows: [
      { issueKey: 'CLOCK-1', criterion: '1.3.1', level: 'A', fixBy: '2026-12-22', text: 'Labels', signedBy: 'acc-1' },
      { issueKey: 'CLOCK-2', criterion: '1.4.3', level: 'AA', fixBy: '2027-02-10', text: 'Contrast', signedBy: 'acc-1' },
    ],
  };
  for (const out of [renderHtml(v, null, { today: '2027-01-10' }), renderMarkdown(v, null, { today: '2027-01-10' })]) {
    assert.ok(out.includes('We planned to fix this by 22 Dec 2026; that date has passed.'));
    // No claim about when it passed: a row can already be overdue on the day it is published.
    assert.ok(!out.includes('since this statement was published'));
    assert.ok(out.includes('We plan to fix this by 10 Feb 2027.'));
  }
  // On the day itself the date has not passed yet, and with no day given nothing changes.
  assert.ok(renderHtml(v, null, { today: '2026-12-22' }).includes('We plan to fix this by 22 Dec 2026.'));
  assert.ok(renderMarkdown(v).includes('We plan to fix this by 22 Dec 2026.'));
});

test('AI availability: the Marketplace copy reads AI as off whatever the stored switch says', async () => {
  const { aiAvailable } = await import('../src/platform/store.js');
  const before = process.env.CLOCK_AI_AVAILABLE;
  try {
    delete process.env.CLOCK_AI_AVAILABLE;
    assert.equal(aiAvailable(), true);
    process.env.CLOCK_AI_AVAILABLE = 'false';
    assert.equal(aiAvailable(), false);
  } finally {
    if (before === undefined) delete process.env.CLOCK_AI_AVAILABLE; else process.env.CLOCK_AI_AVAILABLE = before;
  }
});
