"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { browserClient } from "@/lib/supabase/browser";
import { applyView, counts, DEFAULT_VIEW, isFiltered, type Chip, type Since, type Sort, type Tab, type View } from "@/lib/board/filters";
import type { BoardFind, Member, Need } from "@/lib/board/types";
import { useStored } from "@/lib/useStored";
import { Avatar } from "@/components/Avatar";
import { Ctx, type BoardCtx } from "./context";
import { FilterBar, SINCES, SORTS } from "./FilterBar";
import { FindCard } from "./FindCard";
import { FindRow } from "./FindRow";
import { FindSheet } from "./FindSheet";
import { FindTile } from "./FindTile";
import { PhotoViewer, type ViewerState } from "./PhotoViewer";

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

export function Board({ finds, members, needs, me, capped, nowIso }: { finds: BoardFind[]; members: Member[]; needs: Need[]; me: Member; capped: boolean; nowIso: string }) {
  const router = useRouter();
  const [mode, setMode] = useStored<Mode>("mode", "cards", ["cards", "grid", "list"]);
  const [sort, setSort] = useStored<Sort>("sort", "newest", SORTS.map(([v]) => v));
  const [since, setSince] = useStored<Since>("since", "any", SINCES.map(([v]) => v));
  const [rest, setRest] = useState<Omit<View, "sort" | "since">>(DEFAULT_VIEW);
  const [archive, setArchive] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [viewer, setViewer] = useState<ViewerState>(null);
  const view: View = { ...rest, sort, since };
  const now = useMemo(() => new Date(nowIso), [nowIso]);

  // Realtime: any change to finds/claims/photos → one debounced server refresh (P9: never a storm).
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refresh = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => router.refresh(), 400);
  }, [router]);
  useEffect(() => {
    const sb = browserClient();
    const ch = sb.channel("board");
    for (const table of ["finds", "find_state", "find_photos"]) ch.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    ch.subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      sb.removeChannel(ch);
    };
  }, [refresh]);

  // A find that left the board while its sheet was open (hidden by YOTIS): close it and say so.
  const openFind = openId ? (finds.find((f) => f.source_id === openId) ?? null) : null;
  const lostOpen = !!openId && !openFind;
  useEffect(() => {
    if (!lostOpen) return;
    toast("המציאה הזאת כבר לא בלוח");
    const t = setTimeout(() => setOpenId(null), 0);
    return () => clearTimeout(t);
  }, [lostOpen]);

  const ctx: BoardCtx = useMemo(
    () => ({
      me,
      members,
      needs,
      now,
      refresh,
      open: setOpenId,
      view: (id, index, from) => setViewer({ id, index, from }),
    }),
    [me, members, needs, now, refresh],
  );

  const visible = applyView(finds, view, { me: me.id, needs, now, archive });
  const cnt = counts(finds, me.id);
  const filtered = isFiltered(view);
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
  const viewerFind = viewer ? (finds.find((f) => f.source_id === viewer.id) ?? null) : null;

  return (
    <Ctx.Provider value={ctx}>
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
      <FilterBar view={view} set={set} onClear={clear} filtered={filtered} />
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
            <strong>{archive ? "הארכיון ריק" : empty[0]}</strong>
            {archive ? "מה שנאסף או לא רלוונטי יופיע כאן." : empty[1]}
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
      <FindSheet find={openFind} onClose={() => setOpenId(null)} />
      <PhotoViewer find={viewerFind} state={viewer} onClose={() => setViewer(null)} />
    </Ctx.Provider>
  );
}
