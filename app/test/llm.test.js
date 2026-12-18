/*
 * The spending meter: calls that finish together must all be counted, and calls started
 * together must not all pass a cap check that only some of them should.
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
let budget = { enabled: true, dailyCapUsd: 1, maxTokensPerCall: 800 };
mock.module(here('../src/platform/store.js'), {
  namedExports: {
    keys: {
      llmUsage: (day) => `llm-usage:${day}`,
      llmCall: (day) => `llm-usage:${day}:${Math.random().toString(36).slice(2)}`,
    },
    getBudget: async () => budget,
    // A slow store, so a read and its write are far enough apart for another call to slip between.
    set: async (k, v) => { await tick(3); db.set(k, v); },
    list: async (prefix) => { await tick(3); return [...db].filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value })); },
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

test('a running total written by an earlier build is still counted', async () => {
  const day = new Date().toISOString().slice(0, 10);
  const before = await spentToday();
  db.set(`llm-usage:${day}`, { usd: 0.25, calls: 10, inputTokens: 1, outputTokens: 1 });
  const after = await spentToday();
  assert.equal(after.calls, before.calls + 10);
  assert.ok(Math.abs(after.usd - before.usd - 0.25) < 1e-9);
  db.delete(`llm-usage:${day}`);
});

test('calls started together cannot all pass a cap that has room for only some', async () => {
  db.clear();
  const messages = [{ role: 'user', content: [{ type: 'text', text: 'a bug report' }] }];
  // Worst case for one call here is about $0.002 (800 output tokens on Haiku), so a cap of
  // $0.005 has room for two calls, not eight.
  budget = { enabled: true, dailyCapUsd: 0.005, maxTokensPerCall: 800 };
  const results = await Promise.allSettled(Array.from({ length: 8 }, () => budgetedChat({ purpose: 'test', messages })));
  budget = { enabled: true, dailyCapUsd: 1, maxTokensPerCall: 800 };
  const ok = results.filter((r) => r.status === 'fulfilled').length;
  const refused = results.filter((r) => r.status === 'rejected' && r.reason.code === 'BUDGET_REACHED').length;
  assert.equal(ok, 2, `${ok} calls went ahead`);
  assert.equal(refused, 6);
  assert.equal((await spentToday()).calls, 2);
});
