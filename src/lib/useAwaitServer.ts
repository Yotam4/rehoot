"use client";
import { useEffect, useState } from "react";

export const AWAIT_SERVER_MS = 5000;

/**
 * After a write succeeds, the screen still shows the old server state until the debounced refresh
 * lands (~0.5–1 s). `hold()` keeps the control busy until `value` (the server-derived key the write
 * changes) differs from what it was at send time — or AWAIT_SERVER_MS passes, so a lost refresh
 * never locks the control. Stops a second tap on a stale button (e.g. claiming twice → "X כבר על זה"
 * about yourself).
 */
export function useAwaitServer<T>(value: T): { waiting: boolean; hold: () => void } {
  const [from, setFrom] = useState<{ v: T } | null>(null);
  // Adjust state during render when the server value moves (React's documented pattern).
  if (from && !Object.is(from.v, value)) setFrom(null);
  useEffect(() => {
    if (!from) return;
    const t = setTimeout(() => setFrom(null), AWAIT_SERVER_MS);
    return () => clearTimeout(t);
  }, [from]);
  return { waiting: from !== null, hold: () => setFrom({ v: value }) };
}
