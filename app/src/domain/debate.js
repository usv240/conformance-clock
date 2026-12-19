/*
 * "Get a second opinion": a short AI debate between two candidate criteria.
 *
 * Day 1 showed the real ambiguity is between neighbours such as 1.3.1 Info and
 * Relationships and 4.1.2 Name, Role, Value. One call argues for criterion A, one
 * for criterion B, one summarises where they disagree. The person decides; nothing
 * here confirms anything.
 */
import { WCAG22 } from './wcag.js';
import { firstJson } from './suggest.js';

const describe = (sc) => `${sc} ${WCAG22[sc].name} (Level ${WCAG22[sc].level}): ${WCAG22[sc].text}`;

const report = (title, body) => `Title: ${title || ''}\n\nReport:\n${String(body || '').slice(0, 6000)}`;

/** Messages for the advocate of `sc` against `other`. */
export const advocateMessages = (sc, other, title, body) => [
  {
    role: 'system',
    content: [{
      type: 'text',
      text: [
        'You are one side of a short, honest debate about which WCAG success criterion an accessibility bug fails.',
        `Argue that it fails ${describe(sc)}`,
        `The other side argues for ${describe(other)}`,
        'Use only facts in the report. If your side is weak, say so.',
        'Reply with exactly one JSON object and nothing before or after it: {"argument":"at most 60 words","strength":"strong|moderate|weak"}',
      ].join('\n'),
    }],
  },
  { role: 'user', content: [{ type: 'text', text: report(title, body) }] },
];

/** Messages for the summary of both arguments. */
export const summaryMessages = (a, b, argA, argB) => [
  {
    role: 'system',
    content: [{
      type: 'text',
      text: [
        'Two arguments about which WCAG criterion a bug fails are below.',
        'Summarise where they disagree and what fact in the report would settle it, in at most 2 sentences and at most 45 words.',
        'Do not pick for the reader. Do not explain your reasoning.',
        'Reply with exactly one JSON object and nothing before or after it: {"summary":"..."}',
      ].join('\n'),
    }],
  },
  {
    role: 'user',
    content: [{ type: 'text', text: `For ${a}: ${argA.argument}\n\nFor ${b}: ${argB.argument}` }],
  },
];

const STRENGTHS = ['strong', 'moderate', 'weak'];

/**
 * One advocate's reply. When the reply is not usable JSON (for example the model ran out of
 * tokens mid-sentence), the side is marked `missing` with no strength at all: the screen then
 * shows a neutral line and no badge, because a strength the model never gave would read like
 * a verdict. A strength outside the three allowed words is dropped the same way.
 */
export const parseArgument = (text) => {
  const p = firstJson(text) || {};
  const argument = String(p.argument || '').trim().slice(0, 600);
  if (!argument) return { argument: '', strength: null, missing: true };
  return { argument, strength: STRENGTHS.includes(p.strength) ? p.strength : null };
};

/**
 * The usable part of a JSON string field whose reply was cut off before the closing quote:
 * the text after `"field":"` up to its last full stop, so only whole sentences are kept.
 * Returns '' when there is no such field or no complete sentence in it.
 */
export const partialField = (text, field) => {
  const m = String(text || '').match(new RegExp(`"${field}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`));
  if (!m) return '';
  const body = m[1].replace(/\\"/g, '"').replace(/\\n/g, ' ').replace(/\\\\/g, '\\');
  const stop = body.lastIndexOf('.');
  return stop > 0 ? body.slice(0, stop + 1).trim() : '';
};

/**
 * The neutral summary. A whole JSON reply is used as is, even with prose before it. A reply
 * cut off at the token cap keeps its complete sentences (see partialField), because a
 * one-sentence summary is still useful and the person decides either way.
 */
export const parseSummary = (text) => {
  const whole = String((firstJson(text) || {}).summary || '').trim();
  return (whole || partialField(text, 'summary')).slice(0, 600);
};

/** True when every part of a second opinion came back, so it is worth keeping for the day. */
export const isComplete = (argA, argB, summary) => !argA.missing && !argB.missing && Boolean(summary);

/** The two criteria to debate: the top suggestion and the strongest different one. */
export const pickContenders = (suggestions) => {
  const list = (suggestions || []).map((s) => s.sc).filter((sc) => WCAG22[sc]);
  if (list.length < 2) return null;
  return [list[0], list[1]];
};
