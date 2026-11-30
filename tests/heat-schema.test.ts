/**
 * HEATMAPS H4: the heat.click schema (DESIGN-TRACKING-HEATMAPS-261129 §C.1).
 * Every field is a bounded number, an enum or an allow-listed slug; the object is .strict(); and the
 * conditional rules are refused here, each with its own test:
 * - surface ∈ {marketing, tenant_site} only (spoke_public and in_app are refused);
 * - layer=fixed ⇒ y ≤ 1000 and no docHeight / sectionId / sectionY;
 * - layer=doc ⇒ docHeight present and y ≤ docHeight;
 * - sectionId and sectionY together or neither.
 */
import { describe, expect, test } from "vitest";
import { EVENT_SCHEMAS, HEAT_LAYERS, HEAT_WIDTH_CLASSES, ROUTES, findNonStrictObjects, findUnboundedStrings, parseEvent } from "../src/index";
import { RELLO, VALID, common } from "./fixtures";

const DOC = VALID["heat.click"]!;
const FIXED = { name: "heat.click", ...common(), path: "/pricing", pageId: "pg_8f2k3j4h5g6", widthClass: "s", layer: "fixed", x: 930, y: 40 };
const parse = (e: Record<string, unknown>) => EVENT_SCHEMAS["heat.click"].safeParse(e);
/** The issue paths a refusal names, so each test proves ITS rule refused, not some other one. */
const issuePaths = (e: Record<string, unknown>) => {
  const r = parse(e);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};
const without = (e: Record<string, unknown>, ...keys: string[]) => Object.fromEntries(Object.entries(e).filter(([k]) => !keys.includes(k)));

describe("heat.click: the valid shapes", () => {
  test("the enums are C.1's", () => {
    expect([...HEAT_WIDTH_CLASSES]).toEqual(["s", "m", "l", "x"]);
    expect([...HEAT_LAYERS]).toEqual(["doc", "fixed"]);
  });
  test("a doc-layer click with a section is accepted, and parseEvent takes it by name", () => {
    expect(parse(DOC).success, JSON.stringify(issuePaths(DOC))).toBe(true);
    expect(parseEvent(DOC).ok).toBe(true);
  });
  test("a doc-layer click with no section is accepted", () => {
    expect(parse(without(DOC, "sectionId", "sectionY")).success).toBe(true);
  });
  test("a fixed-layer click (viewport permilles, nothing else) is accepted", () => {
    expect(parse(FIXED).success, JSON.stringify(issuePaths(FIXED))).toBe(true);
  });
  test("tenant_site is accepted like marketing", () => {
    expect(parse({ ...DOC, surface: "tenant_site" }).success).toBe(true);
  });
  test("the guards find no unbounded string and no non-strict object in it", () => {
    expect(findUnboundedStrings(EVENT_SCHEMAS["heat.click"])).toEqual([]);
    expect(findNonStrictObjects(EVENT_SCHEMAS["heat.click"])).toEqual([]);
  });
});

describe("heat.click: the conditional rules (each red first at e5e652f0)", () => {
  test("layer=fixed with docHeight is refused", () => {
    expect(issuePaths({ ...FIXED, docHeight: 900 })).toContain("docHeight");
  });
  test("layer=fixed with sectionId + sectionY is refused", () => {
    const paths = issuePaths({ ...FIXED, sectionId: "pricing", sectionY: 200 });
    expect(paths).toContain("sectionId");
    expect(paths).toContain("sectionY");
  });
  test("layer=fixed with y over 1000 (a permille) is refused", () => {
    expect(issuePaths({ ...FIXED, y: 1001 })).toContain("y");
    expect(parse({ ...FIXED, y: 1000 }).success).toBe(true);
  });
  test("layer=doc without docHeight is refused", () => {
    expect(issuePaths(without(DOC, "docHeight"))).toContain("docHeight");
  });
  test("layer=doc with y below the document's height is refused", () => {
    expect(issuePaths({ ...DOC, y: 4201 })).toContain("y");
    expect(parse({ ...DOC, y: 4200 }).success).toBe(true);
  });
  test("sectionId without sectionY is refused", () => {
    expect(issuePaths(without(DOC, "sectionY"))).toContain("sectionY");
  });
  test("sectionY without sectionId is refused", () => {
    expect(issuePaths(without(DOC, "sectionId"))).toContain("sectionId");
  });
  test("spoke_public is refused (the surface rule, even with a registered template path)", () => {
    expect(issuePaths({ ...DOC, surface: "spoke_public", path: ROUTES[RELLO][0] })).toContain("surface");
  });
  test("in_app is refused (the surface rule, even with a registered template path)", () => {
    expect(issuePaths({ ...DOC, surface: "in_app", path: ROUTES[RELLO][0] })).toContain("surface");
  });
});

describe("heat.click: bounded fields only", () => {
  test.each([
    ["x over 1000", { x: 1001 }],
    ["x negative", { x: -1 }],
    ["x not an integer", { x: 1.5 }],
    ["y over 32767", { y: 32768, docHeight: 32767 }],
    ["docHeight 0", { docHeight: 0, y: 0 }],
    ["docHeight over 32767", { docHeight: 32768 }],
    ["sectionY over 1000", { sectionY: 1001 }],
    ["a sectionId that is not an allow-listed slug", { sectionId: "Pricing Table" }],
    ["a widthClass outside the enum", { widthClass: "xl" }],
    ["a layer outside the enum", { layer: "page" }],
    ["a pageId that is not an id", { pageId: "a b" }],
    ["a string number", { x: "512" }],
  ])("%s is refused", (_label, over) => {
    expect(parse({ ...DOC, ...over }).success).toBe(false);
  });
  test("pageId is required", () => {
    expect(issuePaths(without(DOC, "pageId"))).toContain("pageId");
  });
  test.each(["text", "href", "value", "elementId", "className", "selector", "ctaId"])("an extra key %s is refused (.strict())", (k) => {
    expect(parse({ ...DOC, [k]: "x" }).success).toBe(false);
  });
});
