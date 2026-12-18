/*
 * The daily sweep: which reminder comment, if any, each open failure should get today.
 * At most one comment per threshold per issue, and only the most urgent one unposted.
 */
import { daysBetween, formatDate } from './dates.js';
import { WCAG22 } from './wcag.js';

export const THRESHOLDS = ['due7', 'due0', 'overdue'];
/** One run posts at most this many reminders per project; the rest wait for the next run. */
export const MAX_COMMENTS_PER_RUN = 20;
const URGENCY = { overdue: 0, due0: 1, due7: 2 };

/** The threshold an issue is in today, or null. */
export const thresholdFor = (fixBy, today) => {
  if (!fixBy) return null;
  const left = daysBetween(today, fixBy);
  if (left < 0) return 'overdue';
  if (left === 0) return 'due0';
  if (left <= 7) return 'due7';
  return null;
};

const TEXT = {
  due7: (i, left) => `Conformance Clock: ${left} day${left === 1 ? '' : 's'} left to fix this WCAG ${i.clock.criterion} ${WCAG22[i.clock.criterion]?.name || ''} failure (fix by ${formatDate(i.clock.fixBy)}).`,
  due0: (i) => `Conformance Clock: this WCAG ${i.clock.criterion} failure is due today (${formatDate(i.clock.fixBy)}).`,
  overdue: (i, left) => `Conformance Clock: this WCAG ${i.clock.criterion} failure passed its fix-by date ${-left} day${left === -1 ? '' : 's'} ago (${formatDate(i.clock.fixBy)}). If the published accessibility statement promised that date, it now needs review.`,
};

/** Comments to post today, most urgent first: [{ key, threshold, text }]. */
export const commentsToPost = (failures, today) =>
  failures
    .map((i) => {
      const t = thresholdFor(i.clock.fixBy, today);
      if (!t || i.clock.comments?.[t]) return null;
      const left = daysBetween(today, i.clock.fixBy);
      return { key: i.key, threshold: t, text: TEXT[t](i, left).replace(/\s+\(/, ' (') };
    })
    .filter(Boolean)
    .sort((a, b) => URGENCY[a.threshold] - URGENCY[b.threshold]);
