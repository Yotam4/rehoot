import { initials, memberColor } from "@/lib/members";
import type { Member } from "@/lib/board/types";

export function Avatar({ member, size }: { member: Member | undefined; size?: number }) {
  const style = { background: member ? memberColor(member.id) : "#868e96", ...(size ? { width: size, height: size } : {}) };
  return (
    <span className="av" style={style} aria-hidden="true">
      {member ? initials(member.display_name) : "?"}
    </span>
  );
}
