"use client";
import { useState } from "react";
import { applyView, counts, DEFAULT_VIEW, isFiltered, type Chip, type Since, type Sort, type Tab, type View } from "@/lib/board/filters";
import type { BoardFind } from "@/lib/board/types";
import { useStored } from "@/lib/useStored";
import { Avatar } from "@/components/Avatar";
import { useBoard } from "./context";
import { FilterBar, SINCES, SORTS } from "./FilterBar";
import { FindCard } from "./FindCard";
import { FindRow } from "./FindRow";
import { FindTile } from "./FindTile";

type Mode = "cards" | "grid" | "list";
const MODES: [Mode, string, React.ReactNode][] = [
  ["cards", "כרטיסים", <><rect key="a" x="4" y="3" width="16" height="11" rx="2" /><path key="b" d="M4 18h16M4 21h10" /></>],
  ["grid", "רשת", <><rect key="a" x="4" y="4" width="7" height="7" rx="1.5" /><rect key="b" x="13" y="4" width="7" height="7" rx="1.5" /><rect key="c" x="4" y="13" width="7" height="7" rx="1.5" /><rect key="d" x="13" y="13" width="7" height="7" rx="1.5" /></>],
  ["list", "רשימה", <><rect key="a" x="3" y="4" width="5" height="5" rx="1" /><rect key="b" x="3" y="15" width="5" height="5" rx="1" /><path key="c" d="M11 6h10M11 17h10" /></>],
];
const TABS: [Tab, string][] = [
  ["all", "הכל"],
  ["free", "פנוי"],
  ["mine", "שלי"],
  ["others", "מישהו על זה"],
];
const CHIPS: [Chip, string][] = [
  ["need", "צריך"],
  ["free_price", "חינם"],
  ["car", "נכנס לרכב"],
  ["standout", "בולטים"],
  ["shared", "משותף"],
  ["room", "לחדר שלי"],
];
const EMPTY: Partial<Record<Tab, [string, string]>> = {
  mine: ["עוד לא לקחת כלום", "לחצו ״אני על זה״ על מציאה, והיא תופיע כאן."],
  free: ["כל המציאות תפוסות", "כשיותיס ימצא משהו חדש, הוא יופיע כאן."],
};

/** The board list: tabs, chips, the date sort + dropdown filters, 3 view modes. Sits inside <BoardProvider>. */
export function Board({ finds, capped }: { finds: BoardFind[]; capped: boolean }) {
  const { me, members, needs, now } = useBoard();
  const [mode, setMode] = useStored<Mode>("mode", "cards", ["cards", "grid", "list"]);
  const [sort, setSort] = useStored<Sort>("sort", "newest", SORTS.map(([v]) => v));
  const [since, setSince] = useStored<Since>("since", "any", SINCES.map(([v]) => v));
  const [rest, setRest] = useState<Omit<View, "sort" | "since">>(DEFAULT_VIEW);
  const [archive, setArchive] = useState(false);
  // a person who left the board (revoked) drops out of the filter instead of emptying the list
  const person = members.some((m) => m.id === rest.person) ? rest.person : "any";
  const view: View = { ...rest, person, sort, since };

  const visible = applyView(finds, view, { me: me.id, needs, now, archive });
  const cnt = counts(finds, me.id);
  const filtered = isFiltered(view);
  // in the archive the chips don't apply (they're hidden), but the search and dropdowns do
  const archiveFiltered = archive && isFiltered({ ...view, chips: [] });
  const archiveEmpty = archiveFiltered ? ["שום דבר בארכיון לא מתאים לסינון", "אפשר לנקות את הסינון למעלה."] : ["הארכיון ריק", "מה שנאסף או לא רלוונטי יופיע כאן."];
  const set = (p: Partial<View>) => {
    if (p.sort) setSort(p.sort);
    if (p.since) setSince(p.since);
    const { sort: _s, since: _si, ...r } = p;
    void _s;
    void _si;
    if (Object.keys(r).length) setRest((v) => ({ ...v, ...r }));
  };
  const clear = () => {
    setRest((v) => ({ ...DEFAULT_VIEW, tab: v.tab }));
    setSince("any");
  };
  const toggleChip = (c: Chip) => setRest((v) => ({ ...v, chips: v.chips.includes(c) ? v.chips.filter((x) => x !== c) : [...v.chips, c] }));
  const empty = filtered ? (["אין תוצאות", "נסו לנקות את הסינון."] as const) : (EMPTY[view.tab] ?? (["אין עדיין מציאות", "כשיותיס ימצא משהו, הוא יופיע כאן."] as const));
  const Item = mode === "grid" ? FindTile : mode === "list" ? FindRow : FindCard;

  return (
    <>
      <div className="top">
        <div className="brand">
          <h1>מציאות לדירה</h1>
          <span className="me">
            {me.display_name} <Avatar member={me} />
          </span>
        </div>
        <label className="search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input type="search" placeholder="חיפוש: ספה, מקרר, הוד השרון…" value={rest.q} onChange={(e) => set({ q: e.target.value })} aria-label="חיפוש" />
        </label>
        {archive ? (
          <div className="tabs" role="tablist">
            <button className="tab" role="tab" aria-selected="true">
              ארכיון
            </button>
          </div>
        ) : (
          <div className="tabs" role="tablist">
            {TABS.map(([k, l]) => (
              <button key={k} className="tab" role="tab" aria-selected={view.tab === k} onClick={() => set({ tab: k })}>
                {l} <small>{cnt[k]}</small>
              </button>
            ))}
          </div>
        )}
      </div>
      {!archive && (
        <div className="chips">
          {CHIPS.map(([k, l]) => (
            <button key={k} className="chip" aria-pressed={view.chips.includes(k)} onClick={() => toggleChip(k)}>
              {l}
            </button>
          ))}
        </div>
      )}
      <FilterBar view={view} set={set} onClear={clear} filtered={archive ? archiveFiltered : filtered} members={members} />
      <div className="bar">
        <span aria-live="polite">{visible.length} מציאות</span>
        <div className="modes" role="group" aria-label="תצוגה">
          {MODES.map(([k, l, icon]) => (
            <button key={k} aria-pressed={mode === k} aria-label={l} title={l} onClick={() => setMode(k)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                {icon}
              </svg>
            </button>
          ))}
        </div>
      </div>
      <div className={`feed ${mode}`}>
        {visible.length ? (
          visible.map((f) => <Item key={f.source_id} find={f} />)
        ) : (
          <div className="empty">
            <strong>{archive ? archiveEmpty[0] : empty[0]}</strong>
            {archive ? archiveEmpty[1] : empty[1]}
          </div>
        )}
      </div>
      {capped && <p className="meta" style={{ textAlign: "center", padding: "0 16px 12px" }}>מוצגות 200 המציאות האחרונות</p>}
      <button
        className="more"
        onClick={() => {
          setArchive((a) => !a);
          scrollTo(0, 0);
        }}
      >
        {archive ? "חזרה ללוח" : "ארכיון: נאספו ולא רלוונטיים"}
      </button>
    </>
  );
}
