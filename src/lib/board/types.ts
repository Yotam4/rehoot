import type { AREA, CAR_FIT, CATEGORY } from "@/lib/yotis/schema";

export type Category = (typeof CATEGORY)[number];
export type Area = (typeof AREA)[number];
export type CarFit = (typeof CAR_FIT)[number];
export type FindStatus = "active" | "collected" | "not_relevant";

export type FindState = {
  claimed_by: string | null;
  claimed_at: string | null;
  destination: "shared" | "room" | null;
  destination_member: string | null;
  status: FindStatus;
  availability_confirmed_at: string | null;
  confirmed_by: string | null;
};

export type BoardFind = {
  source_id: string;
  title: string;
  price_ils: number | null;
  city: string | null;
  area: Area;
  category: Category;
  dimensions: string | null;
  condition_note: string | null;
  to_check: string | null;
  pickup_note: string | null;
  car_fit: CarFit | null;
  floor: number | null;
  elevator: boolean | null;
  needs_disassembly: boolean | null;
  condition_score: number | null;
  condition_reason: string | null;
  worth_score: number | null;
  worth_reason: string | null;
  est_new_price_ils: number | null;
  brand_model: string | null;
  age_years: number | null;
  standout: boolean;
  need_key: string | null;
  listing_url: string;
  source_site: string;
  listed_at: string | null;
  last_seen_live_at: string | null;
  pickup_deadline: string | null;
  created_at: string;
  state: FindState;
  photos: { url: string; origin: "yotis" | "member_upload" }[];
};

export type Member = { id: string; display_name: string; is_owner: boolean };
export type Need = { key: string; name: string; category: Category | null; status: string; target: number; owned: number };

export const EMPTY_STATE: FindState = {
  claimed_by: null,
  claimed_at: null,
  destination: null,
  destination_member: null,
  status: "active",
  availability_confirmed_at: null,
  confirmed_by: null,
};

export const CATEGORY_LABEL: Record<Category, string> = {
  bedrooms: "חדרי שינה",
  living: "סלון",
  kitchen: "מטבח",
  utility: "שירות וניקיון",
  music: "מוזיקה ובידור",
  decor: "עיצוב ואירוח",
};
export const AREA_LABEL: Record<Area, string> = { tel_aviv: "תל אביב", hod_hasharon: "הוד השרון", hadera: "חדרה", other: "אזור אחר" };
export const CAR_LABEL: Record<CarFit, string> = { car: "נכנס לרכב", maybe: "אולי נכנס לרכב", van: "צריך טנדר" };
export const CAR_SHORT: Record<CarFit, string> = { car: "רכב", maybe: "אולי ברכב", van: "טנדר" };
