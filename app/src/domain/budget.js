/*
 * Forge LLM spending guard.
 *
 * Forge LLM calls are billed to the app developer. Forge converts tokens to credits at a
 * per-model rate (credits per million tokens, returned by list()), then bills
 * $0.10 per input credit and $0.50 per output credit
 * (developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/).
 * Haiku 5.5 is 5 credits per million tokens: $0.50 per million input, $2.50 per million output.
 *
 * Rules: AI is off until a project admin turns it on, and each site has a daily cap of
 * $1.00 (approved by the builder on 8 Dec 2026). A call is refused before it is made
 * if its worst-case cost would pass the cap.
 */

export const USD_PER_INPUT_CREDIT = 0.1;
export const USD_PER_OUTPUT_CREDIT = 0.5;

/** Fallback credits per million tokens if list() is unavailable (from list() on 8 Dec 2026). */
export const FALLBACK_CREDITS = { 'claude-haiku-5-5': 5, 'claude-sonnet-5-5': 20, 'claude-opus-5-5': 40 };

export const DEFAULT_BUDGET = Object.freeze({
  enabled: false, // a person must turn AI features on
  dailyCapUsd: 1.0, // per site per UTC day
  maxTokensPerCall: 800,
});

/** Input tokens a call is expected to use (characters / 4, rounded up). */
export const estimateInputTokens = (messages) =>
  Math.ceil(
    (messages || []).flatMap((m) => m.content || []).reduce((n, c) => n + String(c.text || '').length, 0) / 4
  );

/** Dollar cost of a call from its token counts and the model's credits per million. */
export const costUsd = (inputTokens, outputTokens, creditsPerMillion) =>
  (inputTokens / 1e6) * creditsPerMillion * USD_PER_INPUT_CREDIT +
  (outputTokens / 1e6) * creditsPerMillion * USD_PER_OUTPUT_CREDIT;

/** Worst case for a call about to be made: estimated input plus the full output cap. */
export const worstCaseUsd = (messages, maxOutput, creditsPerMillion) =>
  costUsd(estimateInputTokens(messages), maxOutput, creditsPerMillion);

const usd = (n) => `$${n.toFixed(2)}`;

/**
 * May this call go ahead?
 * Returns { ok: true } or { ok: false, code, message } with a plain-language message.
 */
export const checkBudget = ({ budget, spentTodayUsd, worstCaseUsd: next }) => {
  if (!budget?.enabled) {
    return { ok: false, code: 'AI_OFF', message: 'AI suggestions are turned off for this site. A project admin can turn them on in Health.' };
  }
  if (spentTodayUsd + next > budget.dailyCapUsd) {
    return {
      ok: false,
      code: 'BUDGET_REACHED',
      message: `Today's AI limit for this site is reached (${usd(spentTodayUsd)} of ${usd(budget.dailyCapUsd)}). Pick the criterion yourself, or try again tomorrow.`,
    };
  }
  return { ok: true };
};

/** The storage key for one site's spend on one UTC day. */
export const usageKey = (day) => `llm-usage:${day}`;
