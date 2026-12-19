/*
 * The only module that calls Forge LLM. Every call:
 *   1. checks the site's switch and $1.00 daily cap (domain/budget.js) before it is made,
 *   2. retries once on a gateway error (day 1 saw two 502s in 166 calls),
 *   3. records the real cost from the returned token counts, one record per call,
 *   4. logs purpose, model, tokens, cost and time, never the text.
 */
import { chat, list as listModels } from '@forge/llm';
import { checkBudget, costUsd, worstCaseUsd, FALLBACK_CREDITS } from '../domain/budget.js';
import { getBudget, set, list, keys } from './store.js';
import { log, logError } from './log.js';

const today = () => new Date().toISOString().slice(0, 10);

/** Credits per million tokens for a model, from Forge's list(); cached per invocation. */
let priceCache;
export const creditsFor = async (model) => {
  if (!priceCache) {
    try {
      const res = await listModels();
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

/** Today's spend so far: the sum of every call recorded today. */
export const spentToday = async () => {
  const total = { usd: 0, calls: 0, inputTokens: 0, outputTokens: 0 };
  // The prefix also matches the single running total that builds before 18 Dec 2026 kept.
  for (const { value } of await list(keys.llmUsage(today()), 5000)) {
    total.usd += value?.usd || 0;
    total.calls += value?.calls || 0;
    total.inputTokens += value?.inputTokens || 0;
    total.outputTokens += value?.outputTokens || 0;
  }
  return total;
};

/*
 * Record one call. Each call writes its own small record and the total is the sum of them.
 * An earlier build kept one running total that every call read, added to and wrote back;
 * calls that finished together overwrote each other, and the 18 Dec run of 83 calls was
 * metered as 80. Separate records cannot overwrite each other, whether the calls come
 * from one run or from several functions at once. Records are kept for three days.
 */
const THREE_DAYS = 3 * 24 * 60 * 60;
const recordUsage = (cost, usage) =>
  set(
    keys.llmCall(today()),
    { usd: cost, calls: 1, inputTokens: usage.input_tokens || 0, outputTokens: usage.output_tokens || 0 },
    THREE_DAYS
  );

/*
 * Worst-case cost of the calls this function has started and not yet recorded. The cap
 * check adds it to the recorded spend, so four calls started together cannot all pass a
 * check that only one of them should. Calls in other functions running at the same moment
 * are not seen here; the overshoot they can cause is one call's cost each (under half a cent).
 */
let reservedUsd = 0;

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
  const worst = worstCaseUsd(messages, cap, credits);
  const spent = await spentToday();
  // No await between this check and the reservation, so calls started together are checked in turn.
  const verdict = checkBudget({ budget, spentTodayUsd: spent.usd + reservedUsd, worstCaseUsd: worst });
  if (!verdict.ok) {
    log('llm.refused', { purpose, code: verdict.code });
    throw new BudgetError(verdict);
  }
  reservedUsd += worst;
  try {
    return await callAndRecord({ purpose, useModel, cap, credits, messages });
  } finally {
    reservedUsd -= worst;
  }
};

/** The model call itself, with one retry, and its usage record. */
const callAndRecord = async ({ purpose, useModel, cap, credits, messages }) => {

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
  try {
    await recordUsage(cost, usage);
  } catch (err) {
    // The call is already billed and answered; losing the answer as well would help nobody.
    logError('llm.meter.failed', err, { purpose });
  }
  const ms = Date.now() - started;
  const content = response.choices?.[0]?.message?.content || [];
  const text = content
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('');
  // For diagnosing replies cut off at the cap: the kinds of content blocks returned, the stop
  // reason and the visible text length. Never the text itself, which can quote a bug report.
  log('llm.call', {
    purpose,
    model: useModel,
    inputTokens: usage.input_tokens,
    outputTokens: usage.output_tokens,
    usd: Number(cost.toFixed(5)),
    ms,
    blocks: content.map((c) => c.type),
    stop: response.choices?.[0]?.finish_reason || response.choices?.[0]?.stop_reason || null,
    textChars: text.length,
  });
  return { text, usage, costUsd: cost, ms, model: useModel };
};
