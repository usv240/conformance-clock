// The in-app accuracy re-run must score exactly as the day-1 Python scorer did, and its
// data must be the frozen set. These tests use the saved day-1 model outputs; no model is called.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { scoreRun, estimateRunUsd } from '../src/domain/accuracy.js';
import { REPORTS, TRUTH, GROUND_TRUTH_SHA256 } from '../src/seed/accuracySet.js';
import { SYSTEM_PROMPT } from '../src/domain/suggest.js';

const spike = (f) => fileURLToPath(new URL(`../../evidence/spike_ai/${f}`, import.meta.url));
const json = (f) => JSON.parse(readFileSync(spike(f), 'utf8'));

test('the bundled set is the frozen day-1 set: 83 reports, ground truth unchanged', () => {
  assert.equal(REPORTS.length, 83);
  assert.equal(TRUTH.length, 83);
  const frozen = readFileSync(spike('ground_truth.sha256'), 'utf8').split(/\s+/)[0];
  assert.equal(GROUND_TRUTH_SHA256, frozen);
  assert.equal(createHash('sha256').update(readFileSync(spike('ground_truth.json'))).digest('hex'), frozen);
  // No report text carries its answer: no criterion number appears in a report sent to the model.
  const leaks = REPORTS.filter((r) => TRUTH.find((t) => t.id === r.id && new RegExp(`\\b${t.truth.replace(/\./g, '\\.')}\\b`).test(`${r.title} ${r.body}`)));
  assert.deepEqual(leaks.map((r) => r.id), []);
});

test('the JS scorer reproduces the day-1 Python results on the saved outputs', () => {
  const day1 = json('results.json').models;
  for (const model of ['claude-haiku-5-5', 'claude-sonnet-5-5']) {
    const s = scoreRun(json(`model_outputs_${model}.json`), TRUTH);
    const py = day1[model];
    assert.equal(s.scored, py.scored, model);
    assert.equal(s.top1, py.top1, model);
    assert.equal(s.top3, py.top3, model);
    assert.equal(s.level1Pct, py.level1_pct, model);
    assert.equal(s.empty, py.empty, model);
  }
});

test('a system error leaves the denominator; a missing answer is not counted as right', () => {
  const truth = [{ id: 1, truth: '1.4.3', level: 'AA' }, { id: 2, truth: '1.1.1', level: 'A' }, { id: 3, truth: '2.1.1', level: 'A' }];
  const s = scoreRun([{ id: 1, suggestions: [{ sc: '1.4.3' }] }, { id: 2, error: 'timeout' }, { id: 3, suggestions: [] }], truth);
  assert.equal(s.scored, 2);
  assert.equal(s.top1, 1);
  assert.equal(s.empty, 1);
  assert.equal(s.top1Pct, 50);
});

test('the run uses the measured prompt, and one Haiku run is estimated well under the $1.00 daily cap', () => {
  assert.match(SYSTEM_PROMPT, /at most 15 words/);
  assert.match(SYSTEM_PROMPT, /at most 3 suggestions/);
  const usd = estimateRunUsd(5); // Haiku 5.5: 5 credits per million tokens
  assert.ok(usd > 0.1 && usd < 0.2, `estimate ${usd}`);
});
