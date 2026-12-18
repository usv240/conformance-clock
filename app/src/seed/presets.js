/*
 * Demo preset for the Import tab: a sample external audit as CSV, viewable in the app and
 * downloadable from the public web trigger (?preset=larkspur). Constructed sample data.
 *
 * The found_on dates are written relative to today (an audit "found" two of the problems
 * 20 and 10 days ago), so the fix-by clock is already running when the sample is tried:
 * confirm one of those rows and it is overdue or due within a week.
 */
import { toCsvRow } from './larkspur.js';
import { addDays } from '../domain/dates.js';

/** [days ago the audit found it, or null, ...the other columns] */
const ROWS = [
  [20, '[Sample audit] Delivery address form: Postcode field has no visible label', 'Placeholder text is the only label and disappears on typing.', '3.3.2', 'Checkout, delivery step', 'checkout'],
  [10, '[Sample audit] Promo code error is not linked to the field', 'Error text appears below the form, not associated with the input.', '3.3.1', 'Cart', 'cart'],
  [10, '[Sample audit] Main menu cannot be skipped', 'No skip link; keyboard users tab through 48 menu links on every page.', '2.4.1', 'Global header', ''],
  [3, '[Sample audit] Account page content reflows badly at 400% zoom', 'Two-dimensional scrolling needed for order totals at 320 CSS pixels.', '1.4.10', 'Account, orders', 'account'],
  [null, '[Sample audit] Carousel autoplays with no pause control', 'Homepage hero rotates every 4 seconds; no pause, stop or hide.', '2.2.2', 'Home page', ''],
];

/** The sample audit as CSV text. `today` is 'YYYY-MM-DD'. */
export const sampleCsv = (today = new Date().toISOString().slice(0, 10)) => {
  const header = ['summary', 'description', 'criterion', 'page_or_component', 'journey', 'found_on'];
  const body = ROWS.map(([ago, ...cols]) => [...cols, ago === null ? '' : addDays(today, -ago)]);
  return `${[header, ...body].map(toCsvRow).join('\n')}\n`;
};
