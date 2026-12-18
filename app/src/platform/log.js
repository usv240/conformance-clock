/*
 * Structured logs: one JSON line per event, readable in the Forge developer console
 * (forge logs). Never log report text, prompts or answers; log sizes and outcomes.
 */
export const log = (event, fields = {}) => {
  // eslint-disable-next-line no-console
  console.log(JSON.stringify({ app: 'conformance-clock', event, at: new Date().toISOString(), ...fields }));
};

export const logError = (event, err, fields = {}) => {
  // eslint-disable-next-line no-console
  console.error(JSON.stringify({ app: 'conformance-clock', event, at: new Date().toISOString(), error: String(err?.message || err).slice(0, 500), ...fields }));
};
