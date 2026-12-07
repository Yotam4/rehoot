"use client";
import type { Area, Category, Member } from "@/lib/board/types";
import { AREA_LABEL, CATEGORY_LABEL } from "@/lib/board/types";
import type { PriceMax, ScoreMin, Since, Sort, View } from "@/lib/board/filters";

type Opt<T extends string> = readonly (readonly [T, string])[];
export const SORTS: Opt<Sort> = [
  ["newest", "חדשות קודם"],
  ["deadline", "דדליין קרוב"],
  ["worth", "הכי שוות"],
  ["cheapest", "הכי זולות"],
];
export const SINCES: Opt<Since> = [
  ["any", "עלו מתי שהוא"],
  ["today", "עלו היום"],
  ["3d", "ב־3 ימים האחרונים"],
  ["week", "בשבוע האחרון"],
  ["month", "בחודש האחרון"],
];
const PRICES: Opt<PriceMax> = [
  ["any", "כל מחיר"],
  ["0", "רק חינם"],
  ["200", "עד ₪200"],
  ["500", "עד ₪500"],
  ["1000", "עד ₪1,000"],
];
const SCORES: Opt<ScoreMin> = [
  ["any", "כל ציון"],
  ["cond7", "מצב 7 ומעלה"],
  ["worth7", "שווה 7 ומעלה"],
  ["both7", "שניהם 7 ומעלה"],
];
const CATS: Opt<Category | "any"> = [["any", "כל הקטגוריות"], ...(Object.entries(CATEGORY_LABEL) as [Category, string][])];
const AREAS: Opt<Area | "any"> = [["any", "כל האזורים"], ...(Object.entries(AREA_LABEL) as [Area, string][])];

function Drop<T extends string>({ label, value, options, onChange, on }: { label: string; value: T; options: Opt<T>; onChange: (v: T) => void; on: boolean }) {
  return (
    <span className={`drop${on ? " on" : ""}`}>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </span>
  );
}

/** The relevance-date sort + the "when did it go up" window + the other dropdown filters. */
export function FilterBar({ view, set, onClear, filtered, members }: { view: View; set: (p: Partial<View>) => void; onClear: () => void; filtered: boolean; members: Member[] }) {
  const people: Opt<string> = [["any", "כל האנשים"], ...members.map((m) => [m.id, m.display_name] as const)];
  return (
    <div className="drops" role="group" aria-label="מיון וסינון">
      <Drop label="מיון" value={view.sort} options={SORTS} onChange={(sort) => set({ sort })} on={false} />
      <Drop label="מתי עלתה המודעה" value={view.since} options={SINCES} onChange={(since) => set({ since })} on={view.since !== "any"} />
      <Drop label="קטגוריה" value={view.category} options={CATS} onChange={(category) => set({ category })} on={view.category !== "any"} />
      <Drop label="אזור" value={view.area} options={AREAS} onChange={(area) => set({ area })} on={view.area !== "any"} />
      <Drop label="מחיר" value={view.priceMax} options={PRICES} onChange={(priceMax) => set({ priceMax })} on={view.priceMax !== "any"} />
      <Drop label="מי על זה או פנה למוכר" value={view.person} options={people} onChange={(person) => set({ person })} on={view.person !== "any"} />
      <Drop label="ציון" value={view.scoreMin} options={SCORES} onChange={(scoreMin) => set({ scoreMin })} on={view.scoreMin !== "any"} />
      {filtered && (
        <button type="button" className="clear" onClick={onClear}>
          ניקוי
        </button>
      )}
    </div>
  );
}
