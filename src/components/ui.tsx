import { formatPrice } from "@/lib/money";

export function Stars({ priority }: { priority: number }) {
  const label = priority === 3 ? "Bardzo chcę" : priority === 2 ? "Chętnie" : "Byłoby miło";
  return (
    <span className="text-amber-500" title={label} aria-label={label}>
      {"★".repeat(priority)}
      <span className="text-stone-300">{"★".repeat(3 - priority)}</span>
    </span>
  );
}

export function Price({ grosze }: { grosze: number | null | undefined }) {
  if (grosze == null) return null;
  return <span className="whitespace-nowrap font-medium">~{formatPrice(grosze)}</span>;
}

export function Thumb({ src }: { src: string | null | undefined }) {
  if (!src) return <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-2xl">🎁</div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" referrerPolicy="no-referrer" loading="lazy" />;
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-500">{children}</p>;
}

export function hostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
