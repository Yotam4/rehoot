"use client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BoardFind } from "@/lib/board/types";

export type ViewerState = { id: string; index: number; from: HTMLElement } | null;

/** Full-screen photos: grows from the tapped thumbnail (FLIP), swipe sideways, swipe down / Esc to close. */
export function PhotoViewer({ find, state, onClose }: { find: BoardFind | null; state: ViewerState; onClose: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const [cur, setCur] = useState(0);
  const [dy, setDy] = useState(0);
  const y0 = useRef<number | null>(null);
  const open = !!(state && find && find.photos.length);

  useLayoutEffect(() => {
    if (!open || !state) return;
    const t = track.current!;
    const w = t.clientWidth;
    t.scrollLeft = (getComputedStyle(t).direction === "rtl" ? -1 : 1) * state.index * w;
    const img = t.children[state.index]?.querySelector("img");
    const r = state.from.getBoundingClientRect();
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (img && !reduce) {
      const ir = img.getBoundingClientRect();
      if (ir.width) {
        img.style.transition = "none";
        img.style.transform = `translate(${r.left + r.width / 2 - (ir.left + ir.width / 2)}px,${r.top + r.height / 2 - (ir.top + ir.height / 2)}px) scale(${r.width / ir.width})`;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            img.style.transition = "transform .38s cubic-bezier(.32,.72,0,1)";
            img.style.transform = "";
          }),
        );
      }
    }
    closeBtn.current?.focus();
    const opener = state.from;
    return () => opener.focus?.();
  }, [open, state]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    // a swipe-down close must not scroll the board behind it
    const html = document.documentElement;
    const prevOverflow = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      html.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open || !find || !state) return null;
  const n = find.photos.length;
  return (
    <div ref={root} className="viewer on" role="dialog" aria-modal="true" aria-label={`תמונות: ${find.title}`} style={{ background: `rgba(0,0,0,${Math.max(0.3, 0.94 - dy / 500)})` }}>
      <span className="vhint">החליקו למטה לסגירה</span>
      <button ref={closeBtn} className="vclose" aria-label="סגירה" onClick={onClose}>
        ×
      </button>
      <div
        ref={track}
        className="vtrack"
        style={dy ? { transform: `translateY(${dy}px) scale(${1 - dy / 1500})`, transition: "none" } : undefined}
        onScroll={(e) => setCur(Math.round(Math.abs(e.currentTarget.scrollLeft) / e.currentTarget.clientWidth))}
        onPointerDown={(e) => {
          y0.current = e.clientY;
        }}
        onPointerMove={(e) => {
          if (y0.current == null) return;
          const d = e.clientY - y0.current;
          setDy(d > 0 ? d : 0);
        }}
        onPointerUp={() => {
          if (dy > 120) onClose();
          y0.current = null;
          setDy(0);
        }}
        onPointerCancel={() => {
          y0.current = null;
          setDy(0);
        }}
      >
        {find.photos.map((p, i) => (
          <div key={i}>
            {/* eslint-disable-next-line @next/next/no-img-element -- signed URL from the private bucket */}
            <img src={p.url} alt={`תמונה ${i + 1} מתוך ${n} של ${find.title}`} draggable={false} />
          </div>
        ))}
      </div>
      {n > 1 && (
        <div className="vdots" aria-hidden="true">
          {find.photos.map((p, i) => (
            <i key={i} className={i === cur ? "on" : ""} />
          ))}
        </div>
      )}
    </div>
  );
}
