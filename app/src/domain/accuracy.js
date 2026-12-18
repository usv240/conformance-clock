/*
 * Scoring for the in-app accuracy re-run of WCAG criterion suggestions.
 *
 * Same rules as evidence/spike_ai/score.py (day 1):
 *   top-1   the first suggestion is the criterion the report's author named
 *   top-3   the author's criterion is among the (at most three) suggestions
 *   level-1 the first suggestion has the same level (A or AA) as the author's criterion
 *   empty   the model gave no usable suggestion
 * A call that failed (a system error, not an answer) is left out of the denominator, as on day 1.
 */
import { WCAG22 } from './wcag.js';

/**
 * Cost of one full run. Day 1 measured about 1,988 tokens per report on Haiku; the first in-app
 * run (18 Dec 2026) cost $0.1524 for 83 reports, so the output share was raised from 300 to 400.
 */
export const ESTIMATE = Object.freeze({
  reports: 83,
  inputTokensPerReport: 1700,
  outputTokensPerReport: 400,
});

/** Dollar estimate for one run on a model with `credits` per million tokens ($0.10 in, $0.50 out per credit). */
export const estimateRunUsd = (credits, e = ESTIMATE) =>
  e.reports * ((e.inputTokensPerReport / 1e6) * credits * 0.1 + (e.outputTokensPerReport / 1e6) * credits * 0.5);

const pct = (n, d) => (d ? Math.round((1000 * n) / d) / 10 : null);

/**
 * outputs: [{ id, suggestions: [{ sc }], error? }]
 * truth:   [{ id, truth, level }]
 */
export const scoreRun = (outputs, truth) => {
  const byId = new Map(outputs.map((o) => [o.id, o]));
  const c = { top1: 0, top3: 0, level1: 0, empty: 0, systemErrors: 0, missing: 0 };
  const confusions = new Map();
  for (const g of truth) {
    const o = byId.get(g.id);
    if (!o) { c.missing += 1; continue; }
    if (o.error) { c.systemErrors += 1; continue; }
    const s = (o.suggestions || []).map((x) => x.sc);
    if (!s.length) c.empty += 1;
    if (s[0] === g.truth) c.top1 += 1;
    if (s.slice(0, 3).includes(g.truth)) c.top3 += 1;
    if (s.length && WCAG22[s[0]]?.level === g.level) c.level1 += 1;
    if (s.length && s[0] !== g.truth) {
      const k = `${g.truth} to ${s[0]}`;
      confusions.set(k, (confusions.get(k) || 0) + 1);
    }
  }
  const scored = truth.length - c.systemErrors - c.missing;
  return {
    n: truth.length,
    scored,
    ...c,
    top1Pct: pct(c.top1, scored),
    top3Pct: pct(c.top3, scored),
    level1Pct: pct(c.level1, scored),
    topConfusions: [...confusions.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([pair, count]) => ({ pair, count })),
  };
};
