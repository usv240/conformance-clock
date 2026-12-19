// Copy check: every "i" tooltip comes from the one registry in src/frontend/copy.js, every
// registry entry is used, and every entry is short and follows the house writing rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { INFO } from '../src/frontend/copy.js';

const FRONTEND = fileURLToPath(new URL('../src/frontend/', import.meta.url));
// Raise this when adding tips. A parse that finds fewer entries fails, so the check can
// never pass silently on an empty or misread registry.
const EXPECTED_MIN_ENTRIES = 31;

const files = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.jsx$/.test(name) ? [p] : [];
  });
// Normalise Windows line endings before any parsing.
const sources = files(FRONTEND).map((p) => ({ p, s: readFileSync(p, 'utf8').replace(/\r\n/g, '\n') }));

/** Sentences: split after . ? or ! followed by a space and a capital letter or digit. */
const sentences = (text) => text.split(/(?<=[.?!])\s+(?=[A-Z0-9"])/).filter((x) => x.trim());

test('the registry has the expected number of entries', () => {
  assert.ok(Object.keys(INFO).length >= EXPECTED_MIN_ENTRIES, `only ${Object.keys(INFO).length} entries`);
});

test('every entry is at most two sentences, with no em dash or emoji', () => {
  const bad = Object.entries(INFO).flatMap(([k, v]) => {
    const out = [];
    if (sentences(v).length > 2) out.push(`${k}: ${sentences(v).length} sentences`);
    if (v.includes('—')) out.push(`${k}: em dash`);
    if (/\p{Extended_Pictographic}/u.test(v)) out.push(`${k}: emoji`);
    return out;
  });
  assert.deepEqual(bad, []);
});

test('every Info control takes its text from the registry, and the key exists', () => {
  const uses = sources.flatMap(({ p, s }) =>
    [...s.matchAll(/<Info\b[^>]*>([\s\S]*?)<\/Info>/g)].map((m) => ({ p, body: m[1].trim() })));
  assert.ok(uses.length >= EXPECTED_MIN_ENTRIES, `only ${uses.length} Info controls found`);
  const bad = uses.filter(({ body }) => {
    const m = body.match(/^\{INFO\.(\w+)\}$/);
    return !m || !(m[1] in INFO);
  });
  assert.deepEqual(bad.map((b) => b.body), []);
});

test('every registry entry is used by at least one Info control', () => {
  const all = sources.map(({ s }) => s).join('\n');
  const unused = Object.keys(INFO).filter((k) => !new RegExp(`\\{INFO\\.${k}\\}`).test(all));
  assert.deepEqual(unused, []);
});

// UI Kit traps found while building, checked so they cannot come back:
//   - SectionMessage `actions` given plain objects crashes the render ("children of e.props").
//   - @forge/react 12.6 has no Skeleton (React error 130).
//   - Controlled Textfield and TextArea drop keystrokes; use defaultValue and a key to reset.
test('no known UI Kit render traps in the frontend', () => {
  const bad = sources.flatMap(({ p, s }) => {
    const out = [];
    if (/actions=\{\s*\[\s*\{/.test(s)) out.push(`${p}: SectionMessage actions as objects`);
    if (/<Skeleton\b/.test(s)) out.push(`${p}: Skeleton`);
    if (/<(Textfield|TextArea)\b[^>]*\svalue=\{/.test(s)) out.push(`${p}: controlled text input`);
    return out;
  });
  assert.deepEqual(bad, []);
});

// House writing rules on everything a person reads: screens, the copy registry, the public
// statement page and the web trigger responses. Strings with a space are read as sentences;
// identifiers such as appearance="error" have none and are skipped.
const USER_FACING = [
  ...sources,
  ...['../src/frontend/copy.js', '../src/domain/statementHtml.js', '../src/handlers/web.js', '../src/services/clock.js', '../src/services/apikeys.js', '../src/services/seed.js', '../src/services/accuracy.js', '../src/domain/budget.js', '../src/domain/status.js']
    .map((f) => fileURLToPath(new URL(f, import.meta.url)))
    .map((p) => ({ p, s: readFileSync(p, 'utf8').replace(/\r\n/g, '\n') })),
];
const sentencesIn = (s) => {
  const noComments = s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
  const quoted = [...noComments.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)].map((m) => m[2]);
  const jsxText = [...noComments.matchAll(/>([^<>{}]+)</g)].map((m) => m[1]);
  return [...quoted, ...jsxText]
    .map((x) => x.trim())
    .filter((x) => /\s/.test(x) && /[a-z]/i.test(x))
    .filter((x) => !/\bthrow\b|Error\(|=>|\);/.test(x)); // a quote matched across code, not a sentence
};

test('copy: no em or en dashes and no emoji anywhere a person reads', () => {
  const bad = USER_FACING.flatMap(({ p, s }) => sentencesIn(s).filter((x) => /[–—]/.test(x) || /\p{Extended_Pictographic}/u.test(x)).map((x) => `${p}: ${x}`));
  assert.deepEqual(bad, []);
});

test('copy: never "wrong", "error" or "mistake" in words a person reads', () => {
  const bad = USER_FACING.flatMap(({ p, s }) =>
    sentencesIn(s)
      .filter((x) => /\b(wrong|errors?|mistakes?)\b/i.test(x))
      // Log event names and developer JSON keys are not read as sentences.
      .filter((x) => !/^[\w.]+$/.test(x))
      .map((x) => `${p.split(/[\\/]/).pop()}: ${x}`));
  assert.deepEqual(bad, []);
});

// Sentence case: after the first word, a capital letter is allowed only for names and terms.
const PROPER = new Set(['AI', 'API', 'WCAG', 'CSV', 'Jira', 'Rovo', 'MCP', 'Atlassian', 'Forge', 'LLM', 'EU', 'JQL', 'Mozilla', 'Bugzilla', 'GitHub', 'VS', 'Code', 'Conformance', 'Clock', 'A', 'AA', 'AAA', 'Level', 'SHA-256', 'UTC', 'Larkspur', 'Outfitters', 'Haiku', 'Sonnet', 'Claude']);
test('copy: headings and tab names are in sentence case', () => {
  const headings = sources.flatMap(({ p, s }) =>
    [...s.matchAll(/<(Heading|Tab)\b[^>]*>([^<{]+)<\/\1>/g)].map((m) => ({ p, t: m[2].trim() })));
  const tabNames = sources.flatMap(({ p, s }) => [...s.matchAll(/TAB_NAMES = \[([^\]]+)\]/g)].flatMap((m) => m[1].split(',').map((t) => ({ p, t: t.trim().replace(/^'|'$/g, '') }))));
  const bad = [...headings, ...tabNames].filter(({ t }) =>
    t.split(/\s+/).slice(1).some((w) => /^[A-Z]/.test(w.replace(/^[("]/, '')) && !PROPER.has(w.replace(/[(),:?."]/g, ''))));
  assert.ok(headings.length >= 15, `only ${headings.length} headings found`);
  assert.deepEqual(bad.map(({ t }) => t), []);
});
