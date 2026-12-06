/** Zamienia tekst typu "149,99" / "150 zł" na grosze. Pusty tekst → null. */
export function parsePrice(input: string | null | undefined): number | null {
  if (input == null) return null;
  const cleaned = String(input)
    .replace(/zł|pln/gi, "")
    .replace(/[\s ]/g, "")
    .trim();
  if (cleaned === "") return null;
  let normalized = cleaned;
  if (normalized.includes(",") && normalized.includes(".")) {
    // "1.299,99" albo "1,299.99": ostatni separator to część dziesiętna
    if (normalized.lastIndexOf(",") > normalized.lastIndexOf(".")) {
      normalized = normalized.replace(/\./g, "").replace(",", ".");
    } else {
      normalized = normalized.replace(/,/g, "");
    }
  } else {
    normalized = normalized.replace(",", ".");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return NaN;
  return Math.round(parseFloat(normalized) * 100);
}

export function formatPrice(grosze: number | null | undefined): string {
  if (grosze == null) return "";
  return new Intl.NumberFormat("pl-PL", {
    style: "currency",
    currency: "PLN",
    minimumFractionDigits: grosze % 100 === 0 ? 0 : 2,
  }).format(grosze / 100);
}

/** Wartość do pola formularza: 14999 → "149,99". */
export function priceInputValue(grosze: number | null | undefined): string {
  if (grosze == null) return "";
  return (grosze / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");
}
