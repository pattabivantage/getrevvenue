import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

/** Pages anyone can open: sign-in and the marketing site. "/" is matched exactly. */
const PUBLIC = ["/login", "/forgot-password", "/admin/login", "/features", "/pricing", "/blog", "/demo", "/robots.txt", "/sitemap.xml"];
const isPublicPath = (path: string) => path === "/" || PUBLIC.some((p) => path === p || path.startsWith(`${p}/`));

/** Refreshes the Supabase session cookie and sends signed-out visitors to /login. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );
  const { data } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const isPublic = isPublicPath(path);

  if (!data.user && !isPublic && !path.startsWith("/api")) {
    const url = request.nextUrl.clone();
    // The platform admin area has its own sign-in page.
    if (path === "/admin" || path.startsWith("/admin/")) {
      url.pathname = "/admin/login";
      url.search = "";
    } else {
      url.pathname = "/login";
      url.searchParams.set("next", path);
    }
    return NextResponse.redirect(url);
  }
  // Signed-in users skip the sign-in page and the home page and go straight to the app.
  if (data.user && (path === "/login" || path === "/")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
