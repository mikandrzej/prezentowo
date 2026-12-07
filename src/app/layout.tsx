import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { currentUser } from "@/server/session";
import { unreadCount } from "@/server/notifications";
import { logoutAction } from "./actions";

export const metadata: Metadata = {
  title: "Prezentowo",
  description: "Listy życzeń prezentowych dla rodziny i znajomych",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const unread = user && !user.mustChangePassword ? await unreadCount(user.id) : 0;
  return (
    <html lang="pl">
      <body className="min-h-screen bg-stone-50 text-stone-800 antialiased">
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <Link href="/" className="text-lg font-bold text-rose-700">🎁 Prezentowo</Link>
            {user && !user.mustChangePassword && (
              <nav className="flex basis-full flex-wrap sm:basis-auto sm:flex-1 items-center gap-x-4 gap-y-1 text-sm">
                <Link href="/" className="hover:text-rose-700">Osoby</Link>
                <Link href="/grona" className="hover:text-rose-700">Grona</Link>
                <Link href="/zakupy" className="hover:text-rose-700">Moje zakupy</Link>
                <Link href="/powiadomienia" className="hover:text-rose-700">
                  🔔 Powiadomienia
                  {unread > 0 && <span className="badge ml-1 bg-rose-600 text-white">{unread}</span>}
                </Link>
                {user.isAdmin && <Link href="/admin" className="hover:text-rose-700">Administracja</Link>}
                <span className="flex-1" />
                <Link href="/konto" className="hover:text-rose-700" title="Moje konto: dane, email, zmiana hasła">👤 {user.displayName}</Link>
                <form action={logoutAction}>
                  <button type="submit" className="text-stone-500 hover:text-rose-700">Wyloguj</button>
                </form>
              </nav>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-4xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
