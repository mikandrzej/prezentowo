import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md card space-y-2 text-center">
      <h1>Nie znaleziono</h1>
      <p className="text-sm text-stone-600">Ta strona nie istnieje albo nie masz do niej dostępu.</p>
      <Link href="/" className="link text-sm">Wróć na start</Link>
    </div>
  );
}
