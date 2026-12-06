"use client";
import { createContext, useContext } from "react";
import type { Member, Need } from "@/lib/board/types";

export type BoardCtx = {
  me: Member;
  members: Member[];
  needs: Need[];
  now: Date;
  open: (id: string) => void;
  view: (id: string, index: number, from: HTMLElement) => void;
  refresh: () => void;
};
export const Ctx = createContext<BoardCtx | null>(null);
export function useBoard(): BoardCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useBoard outside <Board>");
  return c;
}
export const memberOf = (members: Member[], id: string | null) => (id ? members.find((m) => m.id === id) : undefined);
export const nameOf = (members: Member[], id: string | null) => memberOf(members, id)?.display_name ?? "שותף לשעבר";
