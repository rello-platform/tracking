/**
 * HEATMAPS H8 (Platform KA prompt 2507, ruling K2; GH-1706): the engine's two report answers as package schemas.
 *   RP-1  each schema's key set is the engine's current shape, written out here from tracking-engine @ 1108b8b4:
 *         src/scroll-report.ts:133-155 (ScrollReportRow, ScrollReportResponse) and src/heat-report.ts:49, 157-198
 *         (HEAT_GRID, HeatCell, HeatSectionCell, HeatSection, HeatReportResponse). A key added, removed or renamed on
 *         either side turns this red.
 *   RP-2  an engine-shaped answer parses; an extra key, a missing key or a wrong type is refused (every object strict).
 *   RP-3  the arithmetic the engine guarantees is checked: reach shrinks with depth, hostUnknown = (host === null), no
 *         bot rows; the heat grid adds up to its totals and every cell lies inside the echoed grid.
 *   RP-4  the package guards pass: every string bounded, every object strict.
 *   RP-5  sectionReads (KA 2510): optional, so today's engine answer (without it) parses; present, each entry is strict,
 *         a slug and a count, and a section appears once.
 */
import { describe, expect, test } from "vitest";
import {
  HeatCellSchema,
  HeatReportGridSchema,
  HeatReportResponseSchema,
  HeatSectionCellSchema,
  HeatSectionReadSchema,
  HeatSectionSchema,
  REPORT_MAX_DAYS,
  ScrollReportResponseSchema,
  ScrollReportRowSchema,
  findNonStrictObjects,
  findUnboundedStrings,
  type HeatReportResponse,
  type ScrollReportResponse,
} from "../src/index";

const keys = (schema: { shape: Record<string, unknown> }) => Object.keys(schema.shape).sort();
const sorted = (k: string[]) => [...k].sort();

/** The engine's own interfaces, field by field, as they stand at tracking-engine 1108b8b4. */
const ENGINE = {
  scrollRow: ["host", "hostUnknown", "path", "deviceClass", "views", "reached25", "reached50", "reached75", "reached100", "noDepth"],
  scrollResponse: ["tenant", "days", "since", "until", "rows"],
  grid: ["xColumns", "docRowPx", "yCapPx", "docRows", "fixedRows", "sectionBands"],
  heatCell: ["cx", "cy", "n"],
  heatSectionCell: ["cx", "band", "n"],
  heatSection: ["sectionId", "clicks", "medianYPermille", "cells"],
  heatResponse: ["tenant", "host", "path", "widthClass", "days", "since", "until", "grid", "pageViews", "clicks", "unreadable", "doc", "fixed", "sections"],
  heatClicks: ["doc", "fixed", "section"],
};
/** Keys this package adds ahead of the engine: optional, so the engine's answer without them still parses (KA 2510). */
const AHEAD_OF_ENGINE = { heatResponse: ["sectionReads"], heatSectionRead: ["sectionId", "reads"] };

const SCROLL: ScrollReportResponse = {
  tenant: "tenant_rello_growth",
  days: 7,
  since: "2026-11-23T16:00:00.000Z",
  until: "2026-11-30T16:00:00.000Z",
  rows: [
    { host: "hellorallyroo.com", hostUnknown: false, path: "/", deviceClass: "mobile", views: 240, reached25: 200, reached50: 150, reached75: 90, reached100: 40, noDepth: 30 },
    { host: null, hostUnknown: true, path: "/", deviceClass: null, views: 5, reached25: 1, reached50: 1, reached75: 0, reached100: 0, noDepth: 4 },
  ],
};

const HEAT: HeatReportResponse = {
  tenant: "tenant_rello_growth",
  host: "hellorallyroo.com",
  path: "/",
  widthClass: "l",
  days: 7,
  since: "2026-11-23T16:00:00.000Z",
  until: "2026-11-30T16:00:00.000Z",
  grid: { xColumns: 20, docRowPx: 40, yCapPx: 32767, docRows: 820, fixedRows: 20, sectionBands: 10 },
  pageViews: 312,
  clicks: { doc: 9, fixed: 2, section: 7 },
  unreadable: 1,
  doc: [
    { cx: 4, cy: 3, n: 2 },
    { cx: 10, cy: 40, n: 5 },
    { cx: 19, cy: 819, n: 2 },
  ],
  fixed: [{ cx: 18, cy: 0, n: 2 }],
  sections: [
    { sectionId: "hero", clicks: 2, medianYPermille: 40, cells: [{ cx: 4, band: 3, n: 2 }] },
    { sectionId: "pricing", clicks: 5, medianYPermille: 610, cells: [{ cx: 10, band: 0, n: 1 }, { cx: 10, band: 9, n: 4 }] },
  ],
};

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const heatIssues = (v: unknown) => {
  const r = HeatReportResponseSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};
const rowIssues = (v: unknown) => {
  const r = ScrollReportRowSchema.safeParse(v);
  return r.success ? [] : r.error.issues.map((i) => i.path.join("."));
};

describe("RP-1 key sets equal the engine's shapes (tracking-engine 1108b8b4)", () => {
  test("scroll report: row and response", () => {
    expect(keys(ScrollReportRowSchema)).toEqual(sorted(ENGINE.scrollRow));
    expect(keys(ScrollReportResponseSchema)).toEqual(sorted(ENGINE.scrollResponse));
  });
  test("heat report: grid, cell, section cell, section, response and its clicks", () => {
    expect(keys(HeatReportGridSchema)).toEqual(sorted(ENGINE.grid));
    expect(keys(HeatCellSchema)).toEqual(sorted(ENGINE.heatCell));
    expect(keys(HeatSectionCellSchema)).toEqual(sorted(ENGINE.heatSectionCell));
    expect(keys(HeatSectionSchema)).toEqual(sorted(ENGINE.heatSection));
    expect(keys(HeatReportResponseSchema)).toEqual(sorted([...ENGINE.heatResponse, ...AHEAD_OF_ENGINE.heatResponse]));
    expect(keys(HeatSectionReadSchema)).toEqual(sorted(AHEAD_OF_ENGINE.heatSectionRead));
    expect(keys(HeatReportResponseSchema.shape.clicks)).toEqual(sorted(ENGINE.heatClicks));
  });
  test("the window limit is the engine's 92 days", () => {
    expect(REPORT_MAX_DAYS).toBe(92);
  });
});

describe("RP-2 engine-shaped answers parse; anything else is refused", () => {
  test("the scroll and heat fixtures parse unchanged", () => {
    expect(ScrollReportResponseSchema.parse(SCROLL)).toEqual(SCROLL);
    expect(HeatReportResponseSchema.parse(HEAT)).toEqual(HEAT);
  });
  test("an empty window parses (rows: [], and a heat answer with no clicks)", () => {
    expect(ScrollReportResponseSchema.safeParse({ ...SCROLL, rows: [] }).success).toBe(true);
    const none = { ...clone(HEAT), pageViews: 0, clicks: { doc: 0, fixed: 0, section: 0 }, unreadable: 0, doc: [], fixed: [], sections: [] };
    expect(heatIssues(none)).toEqual([]);
  });
  test.each([
    ["an extra top-level key", (h: Record<string, unknown>) => ({ ...h, sectionTimes: [] })],
    ["an extra key in clicks", (h: Record<string, unknown>) => ({ ...h, clicks: { ...(h.clicks as object), total: 11 } })],
    ["an extra key on a cell", (h: Record<string, unknown>) => ({ ...h, doc: [{ cx: 4, cy: 3, n: 2, x: 1 }, ...(h.doc as object[]).slice(1)] })],
    ["pageViews missing", (h: Record<string, unknown>) => Object.fromEntries(Object.entries(h).filter(([k]) => k !== "pageViews"))],
    ["a width class outside s/m/l/x", (h: Record<string, unknown>) => ({ ...h, widthClass: "xl" })],
    ["days over 92", (h: Record<string, unknown>) => ({ ...h, days: 93 })],
    ["a since that is not ISO UTC", (h: Record<string, unknown>) => ({ ...h, since: "2026-11-23 16:00" })],
    ["a section id that is not a slug", (h: Record<string, unknown>) => ({ ...h, sections: [{ ...(h.sections as object[])[0], sectionId: "Hero Section" }, (h.sections as object[])[1]] })],
    ["a count as a string", (h: Record<string, unknown>) => ({ ...h, pageViews: "312" })],
  ])("heat: %s is refused", (_name, change) => {
    expect(heatIssues(change(clone(HEAT) as unknown as Record<string, unknown>)).length).toBeGreaterThan(0);
  });
  test("scroll: an extra key on a row or on the answer is refused", () => {
    expect(rowIssues({ ...SCROLL.rows[0], sessions: 3 })).not.toEqual([]);
    expect(ScrollReportResponseSchema.safeParse({ ...SCROLL, hostUnknownCount: 1 }).success).toBe(false);
  });
});

describe("RP-3 the arithmetic the engine guarantees", () => {
  const row = SCROLL.rows[0]!;
  test.each([
    ["hostUnknown true with a host", { ...row, hostUnknown: true }, "hostUnknown"],
    ["a null host not marked unknown", { ...row, host: null }, "hostUnknown"],
    ["a bot row", { ...row, deviceClass: "bot" }, "deviceClass"],
    ["reached25 + noDepth over views", { ...row, noDepth: 41 }, "reached25"],
    ["reached50 over reached25", { ...row, reached50: 201 }, "reached50"],
    ["reached100 over reached75", { ...row, reached100: 91 }, "reached50"],
    ["0 views", { ...row, views: 0 }, "views"],
  ])("scroll row: %s is refused", (_name, v, path) => {
    expect(rowIssues(v)).toContain(path);
  });

  test.each([
    ["doc cells not adding up to clicks.doc", (h: HeatReportResponse) => { h.clicks.doc = 10; }, "clicks.doc"],
    ["fixed cells not adding up to clicks.fixed", (h: HeatReportResponse) => { h.fixed[0]!.n = 3; }, "clicks.fixed"],
    ["a section's cells not adding up to its clicks", (h: HeatReportResponse) => { h.sections[1]!.clicks = 6; h.clicks.section = 8; }, "sections.1.clicks"],
    ["sections not adding up to clicks.section", (h: HeatReportResponse) => { h.clicks.section = 6; }, "clicks.section"],
    ["more section clicks than doc clicks", (h: HeatReportResponse) => { h.clicks.section = 10; h.sections[1]!.clicks = 8; h.sections[1]!.cells[1]!.n = 7; }, "clicks.section"],
    ["a doc cell past the last row", (h: HeatReportResponse) => { h.doc[2]!.cy = 820; }, "doc.2"],
    ["a doc cell past the last column", (h: HeatReportResponse) => { h.doc[0]!.cx = 20; }, "doc.0"],
    ["a fixed cell past the last viewport row", (h: HeatReportResponse) => { h.fixed[0]!.cy = 20; }, "fixed.0"],
    ["a section band past the last decile", (h: HeatReportResponse) => { h.sections[0]!.cells[0]!.band = 10; }, "sections.0.cells.0"],
    ["the same section twice", (h: HeatReportResponse) => { h.sections[1]!.sectionId = "hero"; }, "sections.1.sectionId"],
    ["a median over 1000 permille", (h: HeatReportResponse) => { h.sections[0]!.medianYPermille = 1001; }, "sections.0.medianYPermille"],
  ])("heat: %s is refused", (_name, change, path) => {
    const h = clone(HEAT);
    change(h);
    expect(heatIssues(h)).toContain(path);
  });

  test("a null median (no click carried docHeight) is allowed", () => {
    const h = clone(HEAT);
    h.sections[0]!.medianYPermille = null;
    expect(heatIssues(h)).toEqual([]);
  });
});

describe("RP-4 the package guards hold for the report schemas", () => {
  test.each([
    ["ScrollReportResponseSchema", ScrollReportResponseSchema],
    ["HeatReportResponseSchema", HeatReportResponseSchema],
  ])("%s: every string bounded, every object strict", (_name, schema) => {
    expect(findUnboundedStrings(schema)).toEqual([]);
    expect(findNonStrictObjects(schema)).toEqual([]);
  });
});

describe("RP-5 sectionReads is optional and checked when present (KA 2510)", () => {
  test("absent (today's engine answer) parses, and stays absent", () => {
    const r = HeatReportResponseSchema.parse(HEAT);
    expect("sectionReads" in r).toBe(false);
  });
  test("present, including a section with no clicks, parses as sent; [] parses", () => {
    const withReads = { ...clone(HEAT), sectionReads: [{ sectionId: "hero", reads: 40 }, { sectionId: "awards", reads: 3 }] };
    expect(HeatReportResponseSchema.parse(withReads)).toEqual(withReads);
    expect(heatIssues({ ...clone(HEAT), sectionReads: [] })).toEqual([]);
  });
  test.each([
    ["a duplicate section", [{ sectionId: "hero", reads: 1 }, { sectionId: "hero", reads: 2 }], "sectionReads.1.sectionId"],
    ["a non-slug id", [{ sectionId: "Hero", reads: 1 }], "sectionReads.0.sectionId"],
    ["a negative count", [{ sectionId: "hero", reads: -1 }], "sectionReads.0.reads"],
    ["an extra key", [{ sectionId: "hero", reads: 1, seconds: 4 }], "sectionReads.0"],
    ["not a list", { hero: 1 }, "sectionReads"],
  ])("%s is refused", (_name, sectionReads, path) => {
    expect(heatIssues({ ...clone(HEAT), sectionReads })).toContain(path);
  });
});
