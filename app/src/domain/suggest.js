/*
 * Prompts and parsers for WCAG criterion suggestions.
 *
 * The prompt is the one measured on day 1 (evidence/DAY1-RESULTS.md, run 2): the
 * Level A and AA criteria, JSON only, at most three suggestions, quotes of at most
 * 15 words. Change it only together with a rerun of evidence/spike_ai.
 */
import { WCAG22 } from './wcag.js';

/** Criteria offered to the model: Level A and AA, as measured on day 1. */
export const SUGGESTABLE = Object.entries(WCAG22).filter(([, c]) => c.level === 'A' || c.level === 'AA');

export const SYSTEM_PROMPT = [
  'You help a software team triage accessibility bug reports.',
  'Given one bug report, suggest which WCAG 2.2 success criteria it fails, most likely first.',
  'Choose only from this list (number, level, name):',
  ...SUGGESTABLE.map(([sc, c]) => `${sc} (${c.level}) ${c.name}`),
  '',
  'Answer with JSON only, no other text, in this shape:',
  '{"suggestions":[{"sc":"1.4.3","why":"a quote of at most 15 words from the report"}]}',
  'Give at most 3 suggestions. If the report does not describe an accessibility failure,',
  'answer {"suggestions":[]}.',
].join('\n');

/** Messages for one report. The report text is data; the system prompt says what to do. */
export const buildMessages = (title, body) => [
  { role: 'system', content: [{ type: 'text', text: SYSTEM_PROMPT }] },
  { role: 'user', content: [{ type: 'text', text: `Title: ${title || ''}\n\nReport:\n${String(body || '').slice(0, 6000)}` }] },
];

/** First {...} block in a model's text, parsed; null when there is none. */
export const firstJson = (text) => {
  const s = String(text || '');
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  try {
    return JSON.parse(s.slice(start, end + 1));
  } catch {
    return null;
  }
};

/** Keep only real criteria, at most three, no duplicates. */
export const parseSuggestions = (text) => {
  const parsed = firstJson(text);
  const seen = new Set();
  return (parsed?.suggestions || [])
    .filter((s) => s && WCAG22[s.sc] && !seen.has(s.sc) && seen.add(s.sc))
    .slice(0, 3)
    .map((s) => ({
      sc: s.sc,
      level: WCAG22[s.sc].level,
      name: WCAG22[s.sc].name,
      why: String(s.why || '').slice(0, 200),
      obsolete: Boolean(WCAG22[s.sc].obsolete),
    }));
};

/** Plain text from a Forge LLM chat response. */
export const responseText = (response) =>
  (response?.choices?.[0]?.message?.content || [])
    .filter((c) => c.type === 'text')
    .map((c) => c.text)
    .join('');
