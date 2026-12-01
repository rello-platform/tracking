/**
 * The Tracking Engine's two admin page reports, as zod schemas and the types inferred from them (HEATMAPS H8; GH-1706,
 * DISCOVERED-RELLO-TRACKING-ENGINE-REPORT-RESPONSE-TYPES-HAVE-NO-IMPORT-PATH-261130; Platform KA prompt 2507 ruling K2).
 *
 *   GET /v1/report/scroll → ScrollReportResponse   (tracking-engine src/scroll-report.ts:133-155 @ 1108b8b4, H2)
 *   GET /v1/report/heat   → HeatReportResponse     (tracking-engine src/heat-report.ts:157-198 @ 1108b8b4, H7), plus one
 *                                                   OPTIONAL field the engine does not send yet: sectionReads (KA 2510)
 *
 * Until now each reader declared its own copy of these shapes (Rello's src/lib/tracking/scroll-report-client.ts for the
 * scroll report), so the engine could change a field and every reader would keep compiling. These schemas are the one
 * shared shape: a reader parses the engine's 200 with `.safeParse()` and treats a failure as an unreadable answer, never
 * as an empty one. The engine switching to build its answers from these types is a later change (not this package's).
 *
 * WHAT A SCHEMA CHECKS. Every object is `.strict()` (an extra key is refused, so a renamed field cannot pass silently)
 * and every string is bounded. Beyond the types, each answer is checked for the arithmetic the engine itself guarantees
 * before it sends one (heat-report.ts:286-291, scroll-report.ts:6-13): the reach counts only shrink with depth, the heat
 * grid adds up to its own totals, and every cell lies inside the grid the answer echoes. An answer that breaks one of
 * those is not a report this package can describe, so it is refused, never repaired.
 *
 * WHAT A SCHEMA DOES NOT CHECK: that the answer is for the tenant, host, path, days or width class the reader asked for,
 * and that the window is exactly `days` long. Those depend on the request, so the reader compares them itself.
 */
import { z } from "zod";
import { HEAT_WIDTH_CLASSES } from "./schemas.js";

/** The engine's longest report window, in days (its TRACKING_DAYS_INVALID rule, both reports). */
export const REPORT_MAX_DAYS = 92;

const COUNT = z.number().int().min(0);
const POSITIVE = z.number().int().min(1);
/** The engine's tenant id rule (heat-report.ts:55, scroll-report.ts:53). */
const TENANT = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]{1,64}$/);
/** ISO 8601 UTC, as the engine writes it with Date#toISOString(). */
const INSTANT = z
  .string()
  .max(40)
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/)
  .refine((v) => Number.isFinite(Date.parse(v)), "not a time");
const DAYS = z.number().int().min(1).max(REPORT_MAX_DAYS);
/** A lower-case host name (heat-report.ts:58). */
const HOST = z
  .string()
  .min(1)
  .max(253)
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/);
/** A stored path: starts with "/", at most 512 characters (the intake's own bound). */
const PATH = z.string().min(1).max(512).regex(/^\//);
/** A data-section id as the engine checks it (heat-report.ts:258). */
const SECTION_ID = z.string().min(1).max(64).regex(/^[a-z0-9-]{1,64}$/);

// ── GET /v1/report/scroll ────────────────────────────────────────────────────

/** One (host, path, deviceClass) group of non-bot page views and how far down they got. */
export const ScrollReportRowSchema = z
  .object({
    /** Lower case; null on rows stored before the engine recorded hosts (then hostUnknown is true). Never "". */
    host: z.string().min(1).max(253).nullable(),
    hostUnknown: z.boolean(),
    path: z.string().min(1).max(512).nullable(),
    /** mobile | tablet | desktop, or null when the event carried none. Never "bot": bots are left out. */
    deviceClass: z.string().min(1).max(32).nullable(),
    views: POSITIVE,
    reached25: COUNT,
    reached50: COUNT,
    reached75: COUNT,
    reached100: COUNT,
    /** Views with no scroll.depth at all (didn't scroll, or the page fit the screen): never 0 % reached. */
    noDepth: COUNT,
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.hostUnknown !== (r.host === null)) ctx.addIssue({ code: "custom", path: ["hostUnknown"], message: "hostUnknown must be exactly host === null" });
    if (r.deviceClass === "bot") ctx.addIssue({ code: "custom", path: ["deviceClass"], message: "bots are left out of the report" });
    if (r.reached25 + r.noDepth > r.views) ctx.addIssue({ code: "custom", path: ["reached25"], message: "reached25 + noDepth is more than views" });
    if (r.reached50 > r.reached25 || r.reached75 > r.reached50 || r.reached100 > r.reached75) {
      ctx.addIssue({ code: "custom", path: ["reached50"], message: "a deeper crossing has more views than a shallower one" });
    }
  });
export type ScrollReportRow = z.infer<typeof ScrollReportRowSchema>;

export const ScrollReportResponseSchema = z
  .object({
    tenant: TENANT,
    days: DAYS,
    /** The window [since, until), from the engine's clock. */
    since: INSTANT,
    until: INSTANT,
    rows: z.array(ScrollReportRowSchema),
  })
  .strict();
export type ScrollReportResponse = z.infer<typeof ScrollReportResponseSchema>;

// ── GET /v1/report/heat ──────────────────────────────────────────────────────

/** The grid the engine groups clicks into (heat-report.ts:49 HEAT_GRID), echoed in every answer. */
export const HeatReportGridSchema = z
  .object({
    xColumns: POSITIVE,
    docRowPx: POSITIVE,
    yCapPx: POSITIVE,
    docRows: POSITIVE,
    fixedRows: POSITIVE,
    sectionBands: POSITIVE,
  })
  .strict();
export type HeatReportGrid = z.infer<typeof HeatReportGridSchema>;

/** One grid cell with clicks. doc: cx a column, cy a docRowPx row. fixed: cx and cy viewport cells. n ≥ 1. */
export const HeatCellSchema = z.object({ cx: COUNT, cy: COUNT, n: POSITIVE }).strict();
export type HeatCell = z.infer<typeof HeatCellSchema>;

/** One cell of a section: band = the sectionY decile, cx = the column. */
export const HeatSectionCellSchema = z.object({ cx: COUNT, band: COUNT, n: POSITIVE }).strict();
export type HeatSectionCell = z.infer<typeof HeatSectionCellSchema>;

export const HeatSectionSchema = z
  .object({
    sectionId: SECTION_ID,
    /** Doc clicks carrying this section: the sum of its cells. */
    clicks: POSITIVE,
    /** Median of y / docHeight over those clicks, in permille: an order HINT only ("approximate"). Null when no click carried docHeight. */
    medianYPermille: z.number().int().min(0).max(1000).nullable(),
    cells: z.array(HeatSectionCellSchema),
  })
  .strict();
export type HeatSection = z.infer<typeof HeatSectionSchema>;

/**
 * One section's section.read count on this page in the window (Platform KA 2510). OPTIONAL on the answer: today's engine
 * does not send it, and a reader must show its absence as "not reported", never as "no sections" (unknown is not absent).
 */
export const HeatSectionReadSchema = z.object({ sectionId: SECTION_ID, reads: COUNT }).strict();
export type HeatSectionRead = z.infer<typeof HeatSectionReadSchema>;

const sumN = (cells: readonly { n: number }[]) => cells.reduce((s, c) => s + c.n, 0);

export const HeatReportResponseSchema = z
  .object({
    tenant: TENANT,
    host: HOST,
    path: PATH,
    widthClass: z.enum(HEAT_WIDTH_CLASSES),
    days: DAYS,
    since: INSTANT,
    until: INSTANT,
    grid: HeatReportGridSchema,
    /** Non-bot page views of this host and path in the window, ALL widths: the denominator. */
    pageViews: COUNT,
    /** Click totals for the asked width class. doc and fixed are never merged; section = doc clicks that carry a section. */
    clicks: z.object({ doc: COUNT, fixed: COUNT, section: COUNT }).strict(),
    /** heat.click rows whose fields could not be read: in no cell and no total. */
    unreadable: COUNT,
    doc: z.array(HeatCellSchema),
    fixed: z.array(HeatCellSchema),
    sections: z.array(HeatSectionSchema),
    /**
     * OPTIONAL (Platform KA 2510): section.read counts for this host and path in the window, by sectionId, including
     * sections with no clicks. Absent = not reported (today's engine); present and [] = no section was read.
     */
    sectionReads: z.array(HeatSectionReadSchema).optional(),
  })
  .strict()
  .superRefine((r, ctx) => {
    const bad = (path: (string | number)[], message: string) => ctx.addIssue({ code: "custom", path, message });
    const { xColumns, docRows, fixedRows, sectionBands } = r.grid;
    r.doc.forEach((c, i) => {
      if (c.cx >= xColumns || c.cy >= docRows) bad(["doc", i], "a doc cell lies outside the grid");
    });
    r.fixed.forEach((c, i) => {
      if (c.cx >= xColumns || c.cy >= fixedRows) bad(["fixed", i], "a fixed cell lies outside the grid");
    });
    const seen = new Set<string>();
    r.sections.forEach((s, i) => {
      if (seen.has(s.sectionId)) bad(["sections", i, "sectionId"], "a section appears twice");
      seen.add(s.sectionId);
      s.cells.forEach((c, j) => {
        if (c.cx >= xColumns || c.band >= sectionBands) bad(["sections", i, "cells", j], "a section cell lies outside the grid");
      });
      if (sumN(s.cells) !== s.clicks) bad(["sections", i, "clicks"], "a section's clicks are not the sum of its cells");
    });
    if (sumN(r.doc) !== r.clicks.doc) bad(["clicks", "doc"], "the doc cells do not add up to clicks.doc");
    if (sumN(r.fixed) !== r.clicks.fixed) bad(["clicks", "fixed"], "the fixed cells do not add up to clicks.fixed");
    const sectionClicks = r.sections.reduce((s, x) => s + x.clicks, 0);
    if (sectionClicks !== r.clicks.section) bad(["clicks", "section"], "the sections do not add up to clicks.section");
    if (r.clicks.section > r.clicks.doc) bad(["clicks", "section"], "more section clicks than doc clicks");
    const readIds = new Set<string>();
    (r.sectionReads ?? []).forEach((x, i) => {
      if (readIds.has(x.sectionId)) bad(["sectionReads", i, "sectionId"], "a section's reads appear twice");
      readIds.add(x.sectionId);
    });
  });
export type HeatReportResponse = z.infer<typeof HeatReportResponseSchema>;
