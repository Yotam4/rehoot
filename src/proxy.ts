import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

// Refreshes the roommate's Supabase session cookie on page requests (Next 16: proxy, not middleware).
// getClaims() verifies the access token locally against the project's cached ES256 key and only calls
// Supabase Auth when the token must be refreshed. getUser() made a network round trip on every tap.
// Nothing here grants access: RLS checks the token on every query.
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return response;
  const sb = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    },
  });
  await sb.auth.getClaims();
  response.headers.set("cache-control", "private, no-store");
  return response;
}

export const config = {
  // pages only: not YOTIS's API, not the cron, not static files
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)"],
};
