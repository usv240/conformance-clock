/*
 * The only module that calls Atlassian's personal data reporting API.
 *
 * It sends account IDs (never names or emails) and the time each was stored, and gets back
 * the accounts that were closed or updated since then. Needs the report:personal-data scope.
 * Forge's client sends at most 90 accounts per request and joins the answers.
 */
import { privacy } from '@forge/api';

/**
 * accounts: [{ accountId, updatedAt }]
 * Returns [{ accountId, status: 'closed' | 'updated' }]; an empty list means nothing changed.
 */
export const reportAccounts = async (accounts) => {
  if (!accounts.length) return [];
  try {
    return (await privacy.reportPersonalData(accounts)) || [];
  } catch (err) {
    // Forge rejects with the HTTP response itself, which has no message of its own.
    const status = err?.status ? `status ${err.status}` : String(err?.message || err);
    throw new Error(`Atlassian did not accept the personal data report (${status}).`);
  }
};
