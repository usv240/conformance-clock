// Safety tests: the app can never change priority, assignee, status or resolution.
// These read the source code itself, so a future change that adds such a write fails the build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
const GUARD = 'platform/jira.js';
// Nothing is exempt: the day-1 spike code was deleted on 8 Dec.
const EXEMPT = new Set([]);

const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.(js|jsx)$/.test(name) ? [p] : [];
  });

const rel = (p) => relative(SRC, p).replace(/\\/g, '/');
const all = files(SRC).filter((p) => !EXEMPT.has(rel(p)));

test('only the guarded client calls Jira', () => {
  const offenders = all
    .filter((p) => rel(p) !== GUARD)
    .filter((p) => /requestJira\s*\(/.test(readFileSync(p, 'utf8')))
    .map(rel);
  assert.deepEqual(offenders, [], `requestJira used outside ${GUARD}`);
});

test('the guarded client writes only to the four allowed routes', () => {
  const code = readFileSync(join(SRC, GUARD), 'utf8');
  // Every requestJira call whose options use PUT, POST or DELETE.
  const calls = [...code.matchAll(/requestJira\(\s*route`([^`]+)`\s*,\s*\{\s*method:\s*'(PUT|POST|DELETE|PATCH)'/g)]
    .map((m) => `${m[2]} ${m[1]}`);
  const allowed = [
    'POST /rest/api/3/search/jql', // read-only search
    'PUT /rest/api/3/app/field/${fieldId}/value',
    'PUT /rest/api/3/issue/${issueKey}/properties/clock',
    'POST /rest/api/3/issue/${issueKey}/comment',
    'POST /rest/api/3/issue',
  ];
  assert.deepEqual(calls.sort(), allowed.sort());
});

test('no code mentions writing priority, assignee, status, resolution or transitions', () => {
  const bad = /\/transitions|\/assignee|"priority"\s*:|priority\s*:\s*\{|"resolution"\s*:|resolution\s*:\s*\{|"assignee"\s*:|assignee\s*:\s*\{|"status"\s*:\s*\{/;
  const offenders = all.filter((p) => bad.test(readFileSync(p, 'utf8'))).map(rel);
  assert.deepEqual(offenders, []);
});

// seed/accuracySet.js is generated data: the 83 public bug reports quoted as their authors wrote
// them (some with emoji). It is sent to the model in the measured run and never shown on screen.
test('no em dashes or emojis in app source or copy', () => {
  const offenders = all
    .filter((p) => !rel(p).endsWith('seed/accuracySet.js'))
    .filter((p) => {
      const s = readFileSync(p, 'utf8');
      return s.includes('—') || /\p{Extended_Pictographic}/u.test(s);
    })
    .map(rel);
  assert.deepEqual(offenders, []);
});

test('createIssue sets only summary, description, labels, type and project', () => {
  const code = readFileSync(join(SRC, GUARD), 'utf8');
  const body = code.slice(code.indexOf('export const createIssue'));
  const literal = body.slice(body.indexOf('const fields = {'), body.indexOf('};', body.indexOf('const fields = {')));
  const fieldNames = [...literal.matchAll(/^\s{4}(\w+):/gm)].map((m) => m[1]);
  assert.deepEqual([...new Set(fieldNames)].sort(), ['issuetype', 'labels', 'project', 'summary']);
  assert.ok(body.includes('fields.description ='));
});

/*
 * Statement safety: a statement is only ever edited, signed or published by a person
 * clicking in the project page. No trigger, scheduled job, Rovo action, MCP tool or
 * web trigger can reach those functions.
 */
const STATEMENT_WRITERS = ['saveHeader', 'editRow', 'signStatementRow', 'publishStatement'];
const SERVICE = 'services/clock.js';
const UI_RESOLVERS = 'handlers/resolvers.js';

test('only the UI resolvers can edit, sign or publish a statement', () => {
  // The frontend reaches the backend only through the UI resolvers, so it is not checked here.
  const offenders = all
    .filter((p) => !rel(p).startsWith('frontend/'))
    .filter((p) => ![SERVICE, UI_RESOLVERS].includes(rel(p)))
    .flatMap((p) => {
      const s = readFileSync(p, 'utf8');
      return STATEMENT_WRITERS.filter((fn) => new RegExp(`\\b${fn}\\b`).test(s)).map((fn) => `${rel(p)} uses ${fn}`);
    });
  assert.deepEqual(offenders, []);
});

test('every statement write checks for a project admin first', () => {
  const code = readFileSync(join(SRC, SERVICE), 'utf8');
  for (const fn of STATEMENT_WRITERS) {
    const start = code.indexOf(`export const ${fn} = async`);
    assert.ok(start >= 0, `${fn} not found`);
    const firstLine = code.slice(code.indexOf('{', start) + 1).trim().split('\n')[0];
    assert.match(firstLine, /^await mustAdmin\(projectKey\);/, `${fn} must call mustAdmin first`);
  }
});

// Anything a click can trigger that posts comments, spends the AI budget or changes a
// site-wide setting must check the person's permission before it does anything else.
test('comment-posting, AI-spending and site-wide actions check permission first', () => {
  const code = readFileSync(join(SRC, SERVICE), 'utf8').replace(/\r\n/g, '\n');
  const firstStatement = (fn) => {
    const start = code.indexOf(`export const ${fn} = async`);
    assert.ok(start >= 0, `${fn} not found`);
    // The first line of the body that is not a comment.
    return code.slice(code.indexOf('{\n', start) + 1).split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('//'));
  };
  const MUST = {
    suggest: /^if \(!\(await canEditIssue\(issueKey\)\)\) throw new Error\(/,
    secondOpinion: /^if \(!\(await canEditIssue\(issueKey\)\)\) throw new Error\(/,
    sweepNow: /^await mustAdmin\(projectKey\);/,
    applyImport: /^await mustAdmin\(projectKey\);/,
    savePolicy: /^await mustAdmin\(projectKey\);/,
    setAiEnabled: /^if \(!\(await canAdministerJira\(\)\)\) throw new Error\(/,
    privacyReportNow: /^if \(!\(await canAdministerJira\(\)\)\) throw new Error\(/,
  };
  for (const [fn, check] of Object.entries(MUST)) assert.match(firstStatement(fn), check, `${fn} must check permission first`);
  // The Health button runs the guarded sweepNow; the unguarded sweepProject is for the daily job only.
  const resolvers = readFileSync(join(SRC, UI_RESOLVERS), 'utf8');
  assert.match(resolvers, /wrap\('sweepNow', \(p, ctx\) => svc\.sweepNow\(projectKeyOf\(ctx\), me\(ctx\)\)\);/);
  assert.ok(!/svc\.sweepProject\b/.test(resolvers), 'a resolver must not call sweepProject directly');
  // The personal data report reads every tracked bug as the app, so no resolver may run it:
  // the Health button only queues it, after the Jira admin check above.
  assert.ok(!/services\/privacy\.js|runPersonalDataReport/.test(resolvers), 'a resolver must not run the personal data report directly');
  const service = readFileSync(join(SRC, SERVICE), 'utf8');
  assert.ok(!/services\/privacy\.js|runPersonalDataReport/.test(service), 'the UI service must not run the personal data report directly');
});

test('rows are signed and versions published as the signed-in person', () => {
  const code = readFileSync(join(SRC, UI_RESOLVERS), 'utf8');
  assert.match(code, /const me = \(ctx\) => ctx\.accountId;/);
  assert.match(code, /signStatementRow\(projectKeyOf\(ctx\), p\.issueKey, me\(ctx\)\)/);
  assert.match(code, /publishStatement\(projectKeyOf\(ctx\), me\(ctx\)\)/);
});

test('Rovo actions, MCP tools, triggers and web triggers only read', () => {
  const manifest = readFileSync(fileURLToPath(new URL('../manifest.yml', import.meta.url)), 'utf8');
  const verbs = [...manifest.matchAll(/actionVerb:\s*(\w+)/g)].map((m) => m[1]);
  assert.ok(verbs.length >= 2, 'expected at least two actions');
  assert.deepEqual([...new Set(verbs)], ['GET']);
  // The only service functions each non-UI entry point may import.
  const allowed = {
    'handlers/actions.js': ['explainFixBy', 'status'],
    'handlers/web.js': ['renderPublished', 'status'],
    // applyRecompute writes fix-by dates (as the panel does); refreshStatementCheck updates the
    // needs-review flag (as the sweep does). Neither signs, edits or publishes a statement.
    'handlers/jobs.js': ['applyRecompute', 'inScope', 'refreshStatementCheck', 'suggest', 'sweepProject'],
  };
  for (const [file, names] of Object.entries(allowed)) {
    const s = readFileSync(join(SRC, file), 'utf8');
    const m = s.match(/import \{([^}]+)\} from '\.\.\/services\/clock\.js'/);
    const imported = m ? m[1].split(',').map((x) => x.trim()).filter(Boolean).sort() : [];
    assert.deepEqual(imported, names, `${file} imports ${imported.join(', ')}`);
  }
});

test('resolvers take the project from the Forge context, never from the payload', () => {
  const code = readFileSync(join(SRC, UI_RESOLVERS), 'utf8');
  assert.doesNotMatch(code, /\b(p|payload)\.projectKey\b/, 'a resolver reads projectKey from the payload');
  assert.doesNotMatch(code, /projectKeyOf\(ctx,/, 'projectKeyOf must take only the context');
  assert.match(code, /const projectKeyOf = \(ctx\) => \{\s*const key = ctx\.extension\?\.project\?\.key;/);
});

test('UI resolvers, Rovo actions and MCP tools read Jira as the signed-in user', () => {
  const resolvers = readFileSync(join(SRC, UI_RESOLVERS), 'utf8');
  assert.match(resolvers, /data: await readAsUser\(\(\) => fn\(/, 'every resolver must run inside readAsUser');
  const actions = readFileSync(join(SRC, 'handlers/actions.js'), 'utf8');
  assert.doesNotMatch(actions, /asApp|@forge\/api/, 'actions must not reach Jira as the app');
  for (const fn of ['status', 'explainFixBy']) {
    const calls = [...actions.matchAll(new RegExp(`\\b${fn}\\(`, 'g'))].length;
    const wrapped = [...actions.matchAll(new RegExp(`readAsUser\\(\\(\\) => ${fn}\\(`, 'g'))].length;
    assert.ok(calls > 0 && calls === wrapped, `every ${fn}() call in actions.js must be wrapped in readAsUser`);
  }
  // With no project named, only projects the asker can see in Jira are picked or named.
  assert.match(actions, /for \(const key of await getProjects\(\)\) if \(await canBrowseProject\(key\)\) visible\.push\(key\);/);
  // The guarded client's searches and issue reads default to the caller's reader, not the app.
  const jira = readFileSync(join(SRC, 'platform/jira.js'), 'utf8');
  assert.match(jira, /export const searchIssues = async \(jql, fields, \{ who = reader\(\)/);
  assert.match(jira, /export const getIssue = \(key, fields, who = reader\(\)\)/);
});
