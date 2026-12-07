"use client";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { browserClient } from "@/lib/supabase/browser";
import { onMyBoard } from "@/lib/board/filters";
import { rpcMessage } from "@/lib/board/rpcErrors";
import type { BoardFind } from "@/lib/board/types";
import { nameOf, useBoard } from "./context";

const XIcon = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <path d="M6 6l12 12M18 6 6 18" />
  </svg>
);

/**
 * The ✕ on an item. Asks first: remove only for me (a private hide, undoable, my archive) or for
 * everyone ("not relevant", everyone's archive). A held item goes for everyone only by its holder
 * or the owner; the dialog says who instead of letting the tap fail.
 */
export function RemoveButton({
  find,
  label = false,
  onDone,
}: {
  find: BoardFind;
  label?: boolean;
  onDone?: () => void;
}) {
  const { me, members, refresh } = useBoard();
  const dlg = useRef<HTMLDialogElement | null>(null);
  const [busy, setBusy] = useState(false);
  // The dialog is mounted only while open: a closed <dialog> in every card would put its title and
  // texts in each card's DOM (and in find-in-page / screen-reader browse mode).
  const [open, setOpen] = useState(false);
  const mount = useCallback((el: HTMLDialogElement | null) => {
    dlg.current = el;
    if (el && !el.open) el.showModal();
  }, []);
  if (!onMyBoard(find)) return null;
  const holder = find.state.claimed_by;
  const canAll = !holder || holder === me.id || me.is_owner;
  const holderName = holder ? nameOf(members, holder) : "";

  const rpc = (fn: string) =>
    browserClient().rpc(fn, { p_source_id: find.source_id });
  async function run(fn: "hide_find_for_me" | "dismiss_find") {
    if (busy) return;
    setBusy(true);
    const { error } = await rpc(fn);
    setBusy(false);
    dlg.current?.close();
    if (error)
      return toast(
        error.message === "held_by_other"
          ? `${error.details || "מישהו"} על זה, אז רק הוא או המנהל יכולים להסיר לכולם`
          : rpcMessage(error),
      );
    onDone?.();
    refresh();
    if (fn === "dismiss_find") return toast("הוסר לכולם ועבר לארכיון");
    toast("הוסר רק אצלך", {
      action: {
        label: "ביטול",
        onClick: async () => {
          const { error: e } = await rpc("unhide_find_for_me");
          toast(e ? rpcMessage(e) : "חזר ללוח שלך");
          refresh();
        },
      },
    });
  }

  return (
    <>
      <button
        type="button"
        className={label ? "ghost rm" : "ghost rm sq"}
        aria-label={`הסרת ${find.title}`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        <XIcon />
        {label && "הסרה"}
      </button>
      {open && (
        <dialog
          ref={mount}
          className="confirm"
          onClose={() => setOpen(false)}
          aria-labelledby={`rm-${find.source_id}`}
          onClick={(e) => e.target === dlg.current && dlg.current?.close()}
        >
          <h2 id={`rm-${find.source_id}`}>להסיר את ״{find.title}״?</h2>
          <button
            className="opt"
            disabled={busy}
            onClick={() => run("hide_find_for_me")}
          >
            <b>רק אצלי</b>
            <span>
              נעלם מהלוח שלך. שאר השותפים עדיין רואים אותו, ואפשר להחזיר אותו
              מהארכיון.
            </span>
          </button>
          <button
            className="opt"
            disabled={busy || !canAll}
            onClick={() => run("dismiss_find")}
          >
            <b>לכולם</b>
            <span>
              {canAll
                ? "עובר לארכיון של כולם כ״לא רלוונטי״."
                : `${holderName} על זה, אז רק ${holderName} או מנהל הלוח יכולים להסיר אותו לכולם.`}
            </span>
          </button>
          <button
            className="ghost"
            style={{ width: "100%" }}
            onClick={() => dlg.current?.close()}
          >
            ביטול
          </button>
        </dialog>
      )}
    </>
  );
}
