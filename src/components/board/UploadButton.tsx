"use client";
import { useRef, useState } from "react";
import { toast } from "sonner";
import type { BoardFind } from "@/lib/board/types";
import { useBoard } from "./context";

const ERR: Record<string, string> = {
  photos_full: "כבר יש 4 תמונות למציאה הזאת",
  too_large: "התמונה גדולה מדי (עד 5MB)",
  not_an_image: "זה לא נראה כמו תמונה",
  not_found: "המציאה הזאת כבר לא בלוח",
  not_member: "החיבור שלך ללוח בוטל",
};

/** Add your own photo of a find (max 4 per find). */
export function UploadButton({ find }: { find: BoardFind }) {
  const { refresh } = useBoard();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  if (find.photos.length >= 4) return null;

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.set("file", file);
      const res = await fetch(`/api/photos/${encodeURIComponent(find.source_id)}`, { method: "POST", body });
      const j = await res.json().catch(() => ({}));
      if (res.ok) toast("התמונה עלתה");
      else toast(ERR[j.error] ?? "ההעלאה לא עבדה, נסו שוב");
    } catch {
      toast("ההעלאה לא עבדה, נסו שוב");
    } finally {
      setBusy(false);
      refresh();
    }
  }

  return (
    <>
      <button
        className="ghost"
        type="button"
        disabled={busy}
        onClick={(e) => {
          e.stopPropagation();
          input.current?.click();
        }}
      >
        {busy ? "מעלים…" : "העלאת תמונה"}
      </button>
      <input ref={input} type="file" accept="image/*" hidden onChange={onPick} />
    </>
  );
}
