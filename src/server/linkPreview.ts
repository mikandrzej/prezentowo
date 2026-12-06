import dns from "node:dns";
import net from "node:net";
import http from "node:http";
import https from "node:https";
import zlib from "node:zlib";

export type LinkPreview = { title: string | null; imageUrl: string | null; priceGrosze: number | null };

const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 4;

/** Czy adres IP jest prywatny / lokalny (ochrona przed SSRF). */
export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateIp(mapped[1]);
    return /^(fc|fd|fe8|fe9|fea|feb|ff)/.test(lower);
  }
  return true;
}

/** lookup, który odrzuca adresy prywatne — sprawdzenie w momencie łączenia (także przy przekierowaniach). */
const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = (addresses as dns.LookupAddress[]).filter((a) => !isPrivateIp(a.address));
    if (list.length === 0) return callback(new Error("Adres niedozwolony"), "", 0);
    if ((options as dns.LookupOptions).all) return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    callback(null, list[0].address, list[0].family);
  });
};

function fetchHtml(url: URL, redirects = 0): Promise<{ html: string; finalUrl: URL }> {
  return new Promise((resolve, reject) => {
    if (url.protocol !== "http:" && url.protocol !== "https:") return reject(new Error("protokół"));
    if (net.isIP(url.hostname) && isPrivateIp(url.hostname)) return reject(new Error("Adres niedozwolony"));
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.get(
      url,
      {
        lookup: safeLookup,
        timeout: TIMEOUT_MS,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; PrezentowoBot/1.0; +link-preview)",
          Accept: "text/html,application/xhtml+xml",
          "Accept-Language": "pl-PL,pl;q=0.9,en;q=0.5",
          "Accept-Encoding": "gzip, deflate, br",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          if (redirects >= MAX_REDIRECTS) return reject(new Error("Za dużo przekierowań"));
          return fetchHtml(new URL(res.headers.location, url), redirects + 1).then(resolve, reject);
        }
        if (status >= 400) {
          res.resume();
          return reject(new Error(`HTTP ${status}`));
        }
        let stream: NodeJS.ReadableStream = res;
        const enc = res.headers["content-encoding"];
        if (enc === "gzip") stream = res.pipe(zlib.createGunzip());
        else if (enc === "deflate") stream = res.pipe(zlib.createInflate());
        else if (enc === "br") stream = res.pipe(zlib.createBrotliDecompress());
        const chunks: Buffer[] = [];
        let size = 0;
        stream.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) {
            req.destroy();
            resolve({ html: Buffer.concat(chunks).toString("utf8"), finalUrl: url });
            return;
          }
          chunks.push(c);
        });
        stream.on("end", () => resolve({ html: Buffer.concat(chunks).toString("utf8"), finalUrl: url }));
        stream.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(new Error("Przekroczono czas")));
    req.on("error", reject);
  });
}

function decodeEntities(s: string) {
  return s
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

function metaContent(html: string, keys: string[]): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const key of keys) {
    for (const tag of tags) {
      const name = tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i)?.[1];
      if (name?.toLowerCase() === key) {
        const content = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const v = content?.[1] ?? content?.[2];
        if (v && v.trim()) return decodeEntities(v.trim());
      }
    }
  }
  return null;
}

function parsePriceValue(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v * 100);
  if (typeof v === "string") {
    const n = parseFloat(v.replace(/\s/g, "").replace(",", "."));
    if (Number.isFinite(n)) return Math.round(n * 100);
  }
  return null;
}

function findJsonLdProduct(html: string): { name?: string; image?: string; price?: number | null } | null {
  const scripts = html.match(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  for (const s of scripts) {
    const body = s.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "");
    let data: unknown;
    try {
      data = JSON.parse(body.trim());
    } catch {
      continue;
    }
    const stack: unknown[] = [data];
    while (stack.length) {
      const node = stack.pop();
      if (Array.isArray(node)) {
        stack.push(...node);
        continue;
      }
      if (!node || typeof node !== "object") continue;
      const obj = node as Record<string, unknown>;
      const type = obj["@type"];
      const isProduct = type === "Product" || (Array.isArray(type) && type.includes("Product"));
      if (isProduct) {
        const offers = Array.isArray(obj.offers) ? obj.offers[0] : obj.offers;
        const o = (offers ?? {}) as Record<string, unknown>;
        const price = parsePriceValue(o.price ?? o.lowPrice);
        const img = Array.isArray(obj.image) ? obj.image[0] : obj.image;
        const image = typeof img === "string" ? img : (img as { url?: string } | undefined)?.url;
        return { name: typeof obj.name === "string" ? obj.name : undefined, image, price };
      }
      if (obj["@graph"]) stack.push(obj["@graph"]);
    }
  }
  return null;
}

export function parsePreview(html: string, baseUrl: URL): LinkPreview {
  const product = findJsonLdProduct(html);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const title =
    metaContent(html, ["og:title", "twitter:title"]) ??
    product?.name ??
    (titleTag ? decodeEntities(titleTag.replace(/\s+/g, " ").trim()) : null);
  let image = metaContent(html, ["og:image", "og:image:url", "twitter:image"]) ?? product?.image ?? null;
  if (image) {
    try {
      const abs = new URL(image, baseUrl);
      image = abs.protocol === "http:" || abs.protocol === "https:" ? abs.toString() : null;
    } catch {
      image = null;
    }
  }
  const metaPrice = metaContent(html, ["product:price:amount", "og:price:amount", "price"]);
  const priceGrosze = product?.price ?? (metaPrice ? parsePriceValue(metaPrice) : null);
  return { title: title?.slice(0, 200) ?? null, imageUrl: image, priceGrosze };
}

export async function fetchLinkPreview(rawUrl: string): Promise<LinkPreview> {
  const url = new URL(rawUrl);
  const { html, finalUrl } = await fetchHtml(url);
  return parsePreview(html, finalUrl);
}
