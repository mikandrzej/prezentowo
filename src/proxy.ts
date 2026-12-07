import { NextResponse, type NextRequest } from "next/server";

// Optymistyczne przekierowanie niezalogowanych; właściwa kontrola odbywa się na serwerze.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("prezentowo_session")) {
    const url = new URL("/logowanie", request.url);
    const next = request.nextUrl.pathname + request.nextUrl.search;
    if (next !== "/") url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!logowanie|rejestracja|zaproszenie|nie-pamietam-hasla|reset-hasla|potwierdz-email|api/|_next/|favicon.ico).*)"],
};
