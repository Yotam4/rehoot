"use client";
import { useRef } from "react";

/**
 * Press and hold (450ms, like the Maayan app). A move over 10px or a lift cancels; the click that
 * follows a fired hold is swallowed so the row doesn't also open. While held, the element gets
 * `data-holding` (on the DOM node, not React state) so CSS can show the hold building.
 */
export function useLongPress(onFire: (el: HTMLElement) => void, ms = 450) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const start = useRef<{ x: number; y: number; el: HTMLElement } | null>(null);
  const fired = useRef(false);
  const stop = () => {
    if (t.current) clearTimeout(t.current);
    t.current = null;
    start.current?.el.removeAttribute("data-holding");
    start.current = null;
  };
  return {
    onPointerDown(e: React.PointerEvent<HTMLElement>) {
      if (e.button !== 0) return;
      fired.current = false;
      const el = e.currentTarget;
      start.current = { x: e.clientX, y: e.clientY, el };
      el.setAttribute("data-holding", "");
      t.current = setTimeout(() => {
        fired.current = true;
        stop();
        navigator.vibrate?.(12);
        onFire(el);
      }, ms);
    },
    onPointerMove(e: React.PointerEvent) {
      const s = start.current;
      if (s && Math.hypot(e.clientX - s.x, e.clientY - s.y) > 10) stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    // no OS menu / text selection callout on a touch hold
    onContextMenu(e: React.MouseEvent) {
      if (start.current || fired.current) e.preventDefault();
    },
    onClickCapture(e: React.MouseEvent) {
      if (fired.current) {
        fired.current = false;
        e.preventDefault();
        e.stopPropagation();
      }
    },
  };
}
