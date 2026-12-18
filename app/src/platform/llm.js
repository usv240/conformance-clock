/*
 * The only module that calls Forge LLM. Every call:
 *   1. checks the site's switch and $1.00 daily cap (domain/budget.js) before it is made,
 *   2. retries once on a gateway error (day 1 saw two 502s in 166 calls),
 *   3. records the real cost from the returned token counts,
 *   4. logs purpose, model, tokens, cost and time, never the text.
 */
import { chat, list } from '@forge/llm';
import { checkBudget, costUsd, worstCaseUsd, FALLBACK_CREDITS } from '../domain/budget.js';
import { getBudget, get, set, keys } from './store.js';
import { log, logError } from './log.js';

const today = () => new Date().toISOString().slice(0, 10);

/** Credits per million tokens for a model, from Forge's list(); cached per invocation. */
let priceCache;
export const creditsFor = async (model) => {
  if (!priceCache) {
    try {
      const res = await list();
      priceCache = Object.fromEntries(
        (res.models || []).map((m) => [m.model, { credits: m.pricing?.inputCreditsPerMillionTokens, status: m.status }])
      );
    } catch (err) {
      logError('llm.list.failed', err);
      priceCache = {};
    }
  }
  return priceCache[model]?.credits ?? FALLBACK_CREDITS[model] ?? 40;
};

export const spentToday = async () => (await get(keys.llmUsage(today()))) || { usd: 0, calls: 0, inputTokens: 0, outputTokens: 0 };

/*
 * Add one call to today's meter. The meter is read, added to and written back, so calls that
 * finish together in one invocation (the measured run makes four at a time) are queued here
 * one after another. Without the queue the 18 Dec run of 83 calls was metered as 80.
 */
let meterQueue = Promise.resolve();
const recordUsage = (cost, usage) => {
  const write = meterQueue.then(async () => {
    const now = await spentToday();
    await set(keys.llmUsage(today()), {
      usd: now.usd + cost,
      calls: now.calls + 1,
      inputTokens: now.inputTokens + (usage.input_tokens || 0),
      outputTokens: now.outputTokens + (usage.output_tokens || 0),
    });
  });
  meterQueue = write.catch(() => {});
  return write;
};

export class BudgetError extends Error {
  constructor(result) {
    super(result.message);
    this.code = result.code;
  }
}

/**
 * Make one budgeted call. Returns { text, usage, costUsd, ms, model }.
 * Throws BudgetError (code AI_OFF or BUDGET_REACHED) without calling the model.
 */
export const budgetedChat = async ({ purpose, model, messages, maxTokens }) => {
  const budget = await getBudget();
  const useModel = model || 'claude-haiku-5-5';
  const cap = Math.min(maxTokens || budget.maxTokensPerCall, budget.maxTokensPerCall);
  const credits = await creditsFor(useModel);
  const spent = await spentToday();
  const verdict = checkBudget({ budget, spentTodayUsd: spent.usd, worstCaseUsd: worstCaseUsd(messages, cap, credits) });
  if (!verdict.ok) {
    log('llm.refused', { purpose, code: verdict.code });
    throw new BudgetError(verdict);
  }

  const started = Date.now();
  let response;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      response = await chat({ model: useModel, max_completion_tokens: cap, messages });
      break;
    } catch (err) {
      logError('llm.call.failed', err, { purpose, attempt });
      if (attempt === 2) throw new Error('The AI service did not answer. Pick the criterion yourself, or try again.');
    }
  }
  const usage = response.usage || {};
  const cost = costUsd(usage.input_tokens || 0, usage.output_tokens || 0, credits);
  await recordUsage(cost, usage);
  const ms = Date.now() - started;
  log('llm.call', { purpose, model: useModel, inputTokens: usage.input_tokens, outputTokens: usage.output_tokens, usd: Number(cost.toFixed(5)), ms });
  const text = (response.choices?.[0]?.message?.content || [])
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('');
  return { text, usage, costUsd: cost, ms, model: useModel };
};
