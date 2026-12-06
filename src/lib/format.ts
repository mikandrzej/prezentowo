const TZ = process.env.APP_TIMEZONE ?? "Europe/Warsaw";

export function formatDate(d: Date) {
  return d.toLocaleDateString("pl-PL", { timeZone: TZ });
}

export function formatDateTime(d: Date, style: "short" | "medium" = "short") {
  return d.toLocaleString("pl-PL", { timeZone: TZ, dateStyle: style, timeStyle: "short" });
}
