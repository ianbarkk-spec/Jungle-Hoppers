/**
 * For things that finish later (joining a room): each begin() makes every earlier attempt stale,
 * and cancel() makes the current one stale, so a late result can be thrown away.
 */
export function latestOnly(): { begin(): () => boolean; cancel(): void } {
  let current = 0;
  return {
    begin() { const mine = ++current; return () => mine === current; },
    cancel() { current++; },
  };
}
