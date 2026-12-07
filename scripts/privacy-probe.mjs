// The privacy matrix against ANY deployment, using only the public (anon) key.
// Usage: node scripts/privacy-probe.mjs <app-url> <supabase-url> <anon-key>
// Exits non-zero on any leak. Never needs a secret.
import { createClient } from "@supabase/supabase-js";

const [app, sbUrl, anonKey] = process.argv.slice(2);
if (!app || !sbUrl || !anonKey) {
  console.error("usage: node scripts/privacy-probe.mjs <app-url> <supabase-url> <anon-key>");
  process.exit(2);
}
let fails = 0;
const check = (name, ok, extra = "") => {
  console.log(`${ok ? "PASS" : "LEAK"} ${name}${extra ? ` (${extra})` : ""}`);
  if (!ok) fails++;
};
const TABLES = ["members", "devices", "invites", "finds", "find_photos", "find_state", "find_outreach", "find_contacts", "needs", "yotis_events", "board_pulse"];
const opts = { auth: { persistSession: false } };

const visitor = createClient(sbUrl, anonKey, opts);
const anon = createClient(sbUrl, anonKey, opts);
const { error: signErr } = await anon.auth.signInAnonymously();
if (signErr) console.log(`note: anonymous sign-in refused (${signErr.message}); anon-user rows skipped`);

for (const t of TABLES) {
  const v = await visitor.from(t).select("*").limit(1);
  check(`no session · ${t}`, !v.data?.length);
  if (!signErr) {
    const a = await anon.from(t).select("*").limit(1);
    check(`anon user, no invite · ${t}`, !a.data?.length);
  }
}
for (const [name, c] of [["no session", visitor], ...(signErr ? [] : [["anon user", anon]])]) {
  const list = await c.storage.from("photos").list("", { limit: 1 });
  check(`${name} · list photos bucket`, !list.data?.length);
  const signed = await c.storage.from("photos").createSignedUrl("sample-sofa/x.webp", 60);
  check(`${name} · sign a photo URL`, !!signed.error);
  for (const fn of ["claim_find", "owner_create_invite", "yotis_upsert_find", "bootstrap_owner_invite", "test_truncate"]) {
    const r = await c.rpc(fn, fn === "claim_find" ? { p_source_id: "x" } : fn === "yotis_upsert_find" ? { p: {} } : {});
    check(`${name} · rpc ${fn} refused`, !!r.error);
  }
}
const pub = await fetch(`${sbUrl}/storage/v1/object/public/photos/sample-sofa/x.webp`);
check("public object URL", !pub.ok, `HTTP ${pub.status}`);

for (const path of ["/", "/pickup", "/owner"]) {
  const html = await (await fetch(`${app}${path}`)).text();
  check(`page ${path} without a session shows no finds`, !/class="cardx"|class="li"|class="tile"/.test(html) && !/listing_url|source_id/.test(html));
}
const api = await fetch(`${app}/api/yotis/finds/sample-sofa`);
check("YOTIS API without a key", api.status === 401, `HTTP ${api.status}`);
const health = await fetch(`${app}/api/health`);
check("health without the cron secret", health.status === 401, `HTTP ${health.status}`);

console.log(fails ? `\n${fails} LEAK(S)` : "\nNO LEAKS");
process.exit(fails ? 1 : 0);
