/*
 * The spending meter: calls that finish together must all be counted.
 * The 18 Dec 2026 in-app run made 83 calls four at a time and the meter showed 80.
 */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const here = (p) => new URL(p, import.meta.url).href;
const tick = (ms) => new Promise((r) => setTimeout(r, ms));

const db = new Map();
mock.module('@forge/llm', {
  namedExports: {
    list: async () => ({ models: [{ model: 'claude-haiku-5-5', pricing: { inputCreditsPerMillionTokens: 5 } }] }),
    chat: async () => {
      await tick(1);
      return { usage: { input_tokens: 1000, output_tokens: 200 }, choices: [{ message: { content: [{ type: 'text', text: 'ok' }] } }] };
    },
  },
});
mock.module(here('../src/platform/store.js'), {
  namedExports: {
    keys: { llmUsage: (day) => `llm-usage:${day}` },
    getBudget: async () => ({ enabled: true, dailyCapUsd: 1, maxTokensPerCall: 800 }),
    // A slow store, so a read and its write are far enough apart for another call to slip between.
    get: async (k) => { await tick(3); return db.get(k); },
    set: async (k, v) => { await tick(3); db.set(k, v); },
  },
});
mock.module(here('../src/platform/log.js'), { namedExports: { log: () => {}, logError: () => {} } });

const { budgetedChat, spentToday } = await import('../src/platform/llm.js');

test('eight calls finishing together are all metered', async () => {
  const messages = [{ role: 'user', content: [{ type: 'text', text: 'a bug report' }] }];
  const results = await Promise.all(Array.from({ length: 8 }, () => budgetedChat({ purpose: 'test', messages })));
  const spent = await spentToday();
  assert.equal(spent.calls, 8);
  assert.equal(spent.inputTokens, 8000);
  assert.equal(spent.outputTokens, 1600);
  const sum = results.reduce((n, r) => n + r.costUsd, 0);
  assert.ok(Math.abs(spent.usd - sum) < 1e-9, `meter ${spent.usd} against calls ${sum}`);
});
