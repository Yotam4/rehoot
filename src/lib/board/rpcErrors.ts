// Plain Hebrew for every error a roommate RPC can raise. One place, used by every action.
export function rpcMessage(e: { message?: string; details?: string } | null | undefined): string {
  switch (e?.message) {
    case "already_claimed":
      return e.details ? `${e.details} כבר על זה` : "מישהו כבר על זה";
    case "not_found":
      return "המציאה הזאת כבר לא בלוח";
    case "forbidden":
      return "רק מי שעל זה (או מנהל הלוח) יכול לשנות";
    case "not_active":
      return "המציאה כבר בארכיון";
    case "not_claimed":
      return "קודם צריך שמישהו יהיה על זה";
    case "not_member":
      return "החיבור שלך ללוח בוטל";
    case "held_by_other":
      return e.details ? `${e.details} על זה, אז רק ${e.details} או המנהל יכולים להסיר לכולם` : "מישהו על זה, אז רק הוא או המנהל יכולים להסיר לכולם";
    case "member_invalid":
      return "השותף הזה כבר לא בלוח";
    default:
      return "משהו לא עבד, נסו שוב";
  }
}
