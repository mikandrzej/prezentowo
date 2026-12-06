import { describe, expect, it } from "vitest";
import { computeRole } from "@/server/access";
import { formatPrice, parsePrice } from "@/lib/money";
import { isPrivateIp, parsePreview } from "@/server/linkPreview";

describe("computeRole", () => {
  const facts = { linkedUserId: "anna", managerIds: ["anna"], viewerIds: ["dawid"], circleIds: ["rodzina"] };
  it("obdarowany nie jest darczyńcą", () => {
    expect(computeRole(facts, "anna", ["rodzina"])).toEqual({ canView: true, isManager: true, isRecipient: true, isGiver: false });
  });
  it("członek grona jest darczyńcą", () => {
    expect(computeRole(facts, "bartek", ["rodzina"]).isGiver).toBe(true);
  });
  it("wybrany znajomy widzi osobę", () => {
    expect(computeRole(facts, "dawid", []).isGiver).toBe(true);
  });
  it("obcy nie widzi", () => {
    expect(computeRole(facts, "obcy", ["inne"]).canView).toBe(false);
  });
  it("opiekun dziecka widzi rezerwacje", () => {
    const child = { linkedUserId: null, managerIds: ["anna", "bartek"], viewerIds: [], circleIds: [] };
    expect(computeRole(child, "bartek", [])).toEqual({ canView: true, isManager: true, isRecipient: false, isGiver: true });
  });
});

describe("parsePrice", () => {
  it.each([
    ["149,99", 14999],
    ["149.99", 14999],
    ["150 zł", 15000],
    ["1 299,00", 129900],
    ["1.299,99", 129999],
    ["1,299.99", 129999],
    ["", null],
  ])("%s → %s", (input, expected) => expect(parsePrice(input)).toBe(expected));
  it("odrzuca bzdury", () => expect(parsePrice("abc")).toBeNaN());
  it("formatuje", () => expect(formatPrice(14999).replace(/\s/g, " ")).toBe("149,99 zł"));
});

describe("isPrivateIp", () => {
  it.each(["127.0.0.1", "10.1.2.3", "192.168.0.1", "172.16.5.4", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1", "0.0.0.0"])(
    "%s jest prywatny",
    (ip) => expect(isPrivateIp(ip)).toBe(true),
  );
  it.each(["8.8.8.8", "151.101.1.1", "2a00:1450:4001::1"])("%s jest publiczny", (ip) => expect(isPrivateIp(ip)).toBe(false));
});

describe("parsePreview", () => {
  const base = new URL("https://sklep.example/p/1");
  it("czyta Open Graph", () => {
    const html = `<html><head><meta property="og:title" content="Klocki &amp; więcej"><meta property="og:image" content="/img/a.jpg"><meta property="product:price:amount" content="199.99"></head></html>`;
    expect(parsePreview(html, base)).toEqual({ title: "Klocki & więcej", imageUrl: "https://sklep.example/img/a.jpg", priceGrosze: 19999 });
  });
  it("czyta JSON-LD Product", () => {
    const html = `<title>Sklep</title><script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Product","name":"Rower","image":["https://cdn.example/r.jpg"],"offers":{"@type":"Offer","price":"1299.00","priceCurrency":"PLN"}}]}</script>`;
    expect(parsePreview(html, base)).toEqual({ title: "Rower", imageUrl: "https://cdn.example/r.jpg", priceGrosze: 129900 });
  });
  it("wraca do <title>", () => {
    expect(parsePreview("<title> Książka </title>", base).title).toBe("Książka");
  });
});
