// One source for a roommate's avatar color and initials.
const PALETTE = ["#2f6fed", "#d9480f", "#0b7a55", "#9c36b5", "#c2255c", "#5c7cfa"];

export function memberColor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}

export const initials = (name: string) => Array.from(name.trim()).slice(0, 2).join("");
