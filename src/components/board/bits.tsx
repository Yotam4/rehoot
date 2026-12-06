"use client";
// Small pieces shared by the three view modes (card / tile / row).
import { deadlineLabel, priceLabel } from "@/lib/board/format";
import { openNeedKeys } from "@/lib/board/filters";
import type { BoardFind, Need } from "@/lib/board/types";

export function Price({ find, className = "price" }: { find: BoardFind; className?: string }) {
  const label = priceLabel(find.price_ils);
  if (!label) return null;
  return <span className={`${className}${find.price_ils === 0 ? " free" : ""}`}>{label}</span>;
}

export function Badges({ find, now, short }: { find: BoardFind; now: Date; short?: boolean }) {
  const dl = deadlineLabel(find.pickup_deadline, now);
  if (!find.standout && !dl) return null;
  return (
    <span className="badges">
      {find.standout && <span className="bdg">{short ? "★" : "★ בולט"}</span>}
      {dl && <span className="bdg dl">{dl}</span>}
    </span>
  );
}

export function needFor(find: BoardFind, needs: Need[]): Need | undefined {
  if (!find.need_key || !openNeedKeys(needs).has(find.need_key)) return undefined;
  return needs.find((n) => n.key === find.need_key);
}

export function Photo({ find, index = 0 }: { find: BoardFind; index?: number }) {
  const p = find.photos[index];
  if (!p) return null;
  // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URLs from a private bucket
  return <img src={p.url} alt={`תמונה ${index + 1} של ${find.title}`} loading={index === 0 ? "lazy" : "eager"} decoding="async" draggable={false} />;
}

export function ListingLink({ find }: { find: BoardFind }) {
  return (
    <a className="src" href={find.listing_url} target="_blank" rel="noopener noreferrer nofollow" onClick={(e) => e.stopPropagation()}>
      למודעה ↗
    </a>
  );
}
