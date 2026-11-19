import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // Refreshes the session; do not run code between client creation and getUser().
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;

  // Disabled accounts: the Auth ban makes getUser() fail with "user_banned"; disabled_at
  // also covers a session whose user still resolves. Skipped on /login to avoid a loop.
  if (pathname !== "/login") {
    let disabled = (userError as { code?: string } | null)?.code === "user_banned";
    if (user && !disabled) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("disabled_at")
        .eq("id", user.id)
        .maybeSingle();
      disabled = !!profile?.disabled_at;
    }
    if (disabled) {
      await supabase.auth.signOut();
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      url.search = "?disabled=1";
      return redirectTo(request, url, response);
    }
  }
  const protectedPath =
    pathname === "/home" ||
    pathname.startsWith("/home/") ||
    pathname === "/leaderboard" ||
    pathname === "/missioni" ||
    pathname === "/malus" ||
    pathname === "/accesso" ||
    pathname === "/accesso/presenti" ||
    pathname === "/tutorial" ||
    pathname === "/host" ||
    pathname.startsWith("/host/");

  if (!user && protectedPath) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return redirectTo(request, url, response);
  }

  return response;
}

/**
 * Redirects, carrying over the cookies the Supabase client set on `response`.
 * A server action fetch would follow a 307 and re-POST the action to the target page,
 * so for those it answers with Next's action redirect header instead, which makes the
 * client do a full navigation to `url`.
 * The `x-action-redirect` handling was verified against Next 16.4.6 (server-action-reducer:
 * a redirect without Flight data takes the completeHardNavigation branch). Re-check it on
 * any Next upgrade.
 */
function redirectTo(request: NextRequest, url: URL, response: NextResponse): NextResponse {
  const redirect = request.headers.has("next-action")
    ? new NextResponse(null, {
        status: 200,
        headers: { "x-action-redirect": `${url.pathname}${url.search};replace` },
      })
    : NextResponse.redirect(url);
  response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return redirect;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|sw\\.js$|api/push/dispatch$|.*\\.(?:svg|png|jpg|jpeg|gif|webp|webmanifest)$).*)",
  ],
};
