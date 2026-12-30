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

/**
 * Runs [run] with [button] disabled, once: a second tap while the first
 * request is on its way does nothing (no second cab request, no "already
 * open" error after a question that went through).
 */
export async function busyWhile(button, run) {
  if (!button || button.disabled) return undefined;
  button.disabled = true;
  try {
    return await run();
  } finally {
    button.disabled = false;
  }
}

// A page that could not load because there was no connection tries again by
// itself, so the person is not left on "Check your internet" with nothing to
// tap. Only while the message it put up is still on the page (a new screen,
// a sign-out or another month cancels it).
export const OFFLINE_RETRY_MS = 30000;

/** Schedules [again] after an offline failure (status 0); true when it did. */
export function retryWhenOffline(status, node, again, later = setTimeout) {
  if (status !== 0 || typeof again !== "function") return false;
  later(() => { if (!node || node.isConnected !== false) again(); }, OFFLINE_RETRY_MS);
  return true;
}

// A family link reads three things at once (the journey, the trip card and the
// family pass), and each fills its own card above the map. The page waits for
// all of them before it shows the cards, but never longer than this.
export const SETTLE_MS = 1500;

/** Calls [done] once: when every read has ended, well or not, or after [ms]. */
export function whenSettled(reads, done, ms = SETTLE_MS, later = setTimeout) {
  let over = false;
  const once = () => { if (!over) { over = true; done(); } };
  later(once, ms);
  return Promise.allSettled(reads).then(once);
}
