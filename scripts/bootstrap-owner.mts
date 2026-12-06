// Prints the FIRST owner's invite link to stdout, once. Run by the owner on their own machine:
//   NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… APP_URL=https://… npx tsx scripts/bootstrap-owner.mts
// Never writes a file or a log. Refused once an owner exists.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const app = process.env.APP_URL;
if (!url || !key || !app) {
  console.error("Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and APP_URL.");
  process.exit(1);
}

const sb = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await sb.rpc("bootstrap_owner_invite");
if (error) {
  console.error(error.message === "owner_exists" ? "An owner already exists. Use the owner page to invite." : `Failed: ${error.message}`);
  process.exit(1);
}
process.stdout.write(`${app.replace(/\/$/, "")}/join/${data}\n(valid 48 hours, works once)\n`);
