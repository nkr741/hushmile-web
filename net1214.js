// Request deadlines for every page (audit, 14 Dec 2026). On a weak signal a
// request can hang with no answer at all; without a deadline the page would
// say "Loading…" or "Saving…" for ever. With one, the request ends as
// "offline" (status 0) and the page shows its usual "check your internet"
// line with its retry. Browsers without AbortSignal.timeout keep the old
// behaviour.
export const REQUEST_MS = 25000;
// A PDF or a CSV can take longer on 2G.
export const FILE_MS = 60000;

/** fetch options with a deadline added (an existing signal is kept). */
export function withDeadline(init = {}, ms = REQUEST_MS) {
  const A = globalThis.AbortSignal;
  if ((init && init.signal) || !A || typeof A.timeout !== "function") return init;
  return { ...init, signal: A.timeout(ms) };
}
