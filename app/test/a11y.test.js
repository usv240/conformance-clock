// Accessibility checks on the public statement page (src/domain/statementHtml.js).
//
// Two parts, because no single tool covers both:
//   1. axe-core, run in jsdom, checks the structure: language, title, headings, landmarks,
//      lists and link names. jsdom does no layout, so axe cannot measure colour contrast there.
//   2. So the contrast of every text colour in the page's own stylesheet is computed here,
//      with the WCAG 2.2 formula, for the light scheme and for the dark scheme.
//
// This is an automated check. It does not replace a manual audit with a screen reader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import axe from 'axe-core';
import { renderHtml } from '../src/domain/statementHtml.js';

// A statement with every optional part present: a scope link, rows with and without a
// fix-by date, a method and an enforcement section.
const FULL = {
  n: 3, target: 'AA', status: 'partially', publishedAt: '2026-12-08T10:00:00Z',
  header: {
    organisation: 'Larkspur Outfitters', scope: 'the Larkspur shop', scopeUrl: 'https://example.com/',
    contact: 'accessibility@example.com', method: 'Self-assessment, tracked in Jira',
    enforcement: 'If you are not happy with our reply, contact your national enforcement body.',
  },
  rows: [
    { issueKey: 'CLOCK-3', criterion: '1.3.1', level: 'A', fixBy: '2026-12-22', signedBy: 'acc-1',
      text: 'Checkout: expiry boxes are unlabeled. This fails WCAG 1.3.1 Info and Relationships.' },
    { issueKey: 'CLOCK-9', criterion: '1.4.13', level: 'AA', fixBy: null, signedBy: 'acc-2',
      text: 'Product page: the hover card cannot be dismissed' },
  ],
};
// The other shape: fully conformant, so no list of issues and no optional sections.
const EMPTY = {
  n: 1, target: 'AA', status: 'fully', publishedAt: '2026-12-08T10:00:00Z',
  header: { organisation: 'Larkspur Outfitters', scope: 'the Larkspur shop', contact: 'accessibility@example.com' },
  rows: [],
};
const NAMES = { 'acc-1': 'Sam Rivera', 'acc-2': 'Noor Haddad' };

/** Run axe-core's WCAG A and AA rules, plus best practices, on a rendered page. */
const runAxe = async (html) => {
  const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true });
  dom.window.eval(axe.source);
  const results = await dom.window.axe.run(dom.window.document, {
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
    // jsdom has no layout engine, so this rule cannot run; the next test covers contrast.
    rules: { 'color-contrast': { enabled: false } },
  });
  dom.window.close();
  // The result arrays were made inside jsdom's own JavaScript realm, so a strict comparison
  // with an array made here fails even when both are empty. Copy the parts used into this realm.
  const ids = (list) => Array.from(list, (x) => ({ id: String(x.id), help: String(x.help) }));
  return { passes: ids(results.passes), violations: ids(results.violations), incomplete: ids(results.incomplete) };
};

for (const [name, v] of [['a statement with known issues', FULL], ['a fully conformant statement', EMPTY]]) {
  test(`public page: axe-core finds no violations in ${name}`, async () => {
    const results = await runAxe(renderHtml(v, NAMES));
    // Guard against an empty run passing by default: the structural rules must have run.
    const ran = new Set(results.passes.map((r) => r.id));
    for (const id of ['html-has-lang', 'document-title', 'heading-order', 'region', 'meta-viewport']) {
      assert.ok(ran.has(id), `axe rule ${id} did not run`);
    }
    assert.deepEqual(results.violations.map((x) => `${x.id}: ${x.help}`), []);
    // In jsdom axe cannot finish these two page-level rules, so it reports them as
    // "incomplete". Nothing else may be left undecided, and both are checked directly below.
    const undecided = results.incomplete.map((x) => x.id).filter((id) => !['landmark-one-main', 'page-has-heading-one'].includes(id));
    assert.deepEqual(undecided, []);
    const doc = new JSDOM(renderHtml(v, NAMES)).window.document;
    assert.equal(doc.querySelectorAll('main').length, 1, 'exactly one main landmark');
    assert.equal(doc.querySelectorAll('h1').length, 1, 'exactly one h1');
    // Every piece of content sits inside the main landmark.
    assert.deepEqual([...doc.body.children].map((el) => el.tagName), ['MAIN']);
  });
}

test('public page: the scope link has a name that says where it goes', async () => {
  const results = await runAxe(renderHtml(FULL, NAMES));
  assert.ok(results.passes.some((r) => r.id === 'link-name'), 'axe rule link-name did not run');
});

test('public page: headings go h1 then h2, with no level skipped', () => {
  const doc = new JSDOM(renderHtml(FULL, NAMES)).window.document;
  const levels = [...doc.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((h) => Number(h.tagName[1]));
  assert.equal(levels.filter((l) => l === 1).length, 1, 'exactly one h1');
  levels.forEach((l, i) => assert.ok(i === 0 || l - levels[i - 1] <= 1, `heading level skipped at ${i}`));
  // No script on the page, and zoom is not blocked.
  assert.equal(doc.querySelectorAll('script').length, 0);
  assert.ok(!/user-scalable\s*=\s*no|maximum-scale/i.test(doc.querySelector('meta[name=viewport]').content));
});

// ---------------------------------------------------------------- contrast, WCAG 2.2 formula
const channel = (c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
/** Read --name:#rrggbb pairs out of one CSS block. */
const vars = (css) => Object.fromEntries([...css.matchAll(/--(\w+):(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]));

test('public page: every text colour meets 4.5:1 in the light and the dark scheme', () => {
  const css = renderHtml(FULL, NAMES).match(/<style>([\s\S]*?)<\/style>/)[1];
  const light = vars(css.match(/:root\{[^}]*\}/)[0]);
  const dark = vars(css.match(/prefers-color-scheme:dark\)\{:root\{[^}]*\}/)[0]);
  // The page uses three text colours on one background; the parse must find all of them.
  for (const scheme of [light, dark]) assert.deepEqual(Object.keys(scheme).sort(), ['bg', 'fg', 'line', 'link', 'muted']);
  const measured = [];
  for (const [label, s] of [['light', light], ['dark', dark]]) {
    for (const k of ['fg', 'muted', 'link']) measured.push([`${label} ${k}`, contrast(s[k], s.bg)]);
  }
  const low = measured.filter(([, r]) => r < 4.5).map(([k, r]) => `${k}: ${r.toFixed(2)}`);
  assert.deepEqual(low, [], `measured: ${measured.map(([k, r]) => `${k} ${r.toFixed(2)}`).join(', ')}`);
  // Every text colour in the stylesheet must come from those variables, so none is unmeasured.
  const literal = css.replace(/:root\{[^}]*\}/g, '').match(/(?<![-\w])color:\s*#[0-9a-f]{3,6}/gi);
  assert.equal(literal, null, 'a text colour is set outside the measured variables');
});

test('contrast formula: black on white is 21:1', () => {
  assert.equal(Math.round(contrast('#000000', '#ffffff')), 21);
  assert.ok(contrast('#777777', '#ffffff') < 4.5, 'a known failing pair must fail');
});
