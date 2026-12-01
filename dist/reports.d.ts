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
/** The engine's longest report window, in days (its TRACKING_DAYS_INVALID rule, both reports). */
export declare const REPORT_MAX_DAYS = 92;
/** One (host, path, deviceClass) group of non-bot page views and how far down they got. */
export declare const ScrollReportRowSchema: z.ZodObject<{
    host: z.ZodNullable<z.ZodString>;
    hostUnknown: z.ZodBoolean;
    path: z.ZodNullable<z.ZodString>;
    deviceClass: z.ZodNullable<z.ZodString>;
    views: z.ZodNumber;
    reached25: z.ZodNumber;
    reached50: z.ZodNumber;
    reached75: z.ZodNumber;
    reached100: z.ZodNumber;
    noDepth: z.ZodNumber;
}, z.core.$strict>;
export type ScrollReportRow = z.infer<typeof ScrollReportRowSchema>;
export declare const ScrollReportResponseSchema: z.ZodObject<{
    tenant: z.ZodString;
    days: z.ZodNumber;
    since: z.ZodString;
    until: z.ZodString;
    rows: z.ZodArray<z.ZodObject<{
        host: z.ZodNullable<z.ZodString>;
        hostUnknown: z.ZodBoolean;
        path: z.ZodNullable<z.ZodString>;
        deviceClass: z.ZodNullable<z.ZodString>;
        views: z.ZodNumber;
        reached25: z.ZodNumber;
        reached50: z.ZodNumber;
        reached75: z.ZodNumber;
        reached100: z.ZodNumber;
        noDepth: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type ScrollReportResponse = z.infer<typeof ScrollReportResponseSchema>;
/** The grid the engine groups clicks into (heat-report.ts:49 HEAT_GRID), echoed in every answer. */
export declare const HeatReportGridSchema: z.ZodObject<{
    xColumns: z.ZodNumber;
    docRowPx: z.ZodNumber;
    yCapPx: z.ZodNumber;
    docRows: z.ZodNumber;
    fixedRows: z.ZodNumber;
    sectionBands: z.ZodNumber;
}, z.core.$strict>;
export type HeatReportGrid = z.infer<typeof HeatReportGridSchema>;
/** One grid cell with clicks. doc: cx a column, cy a docRowPx row. fixed: cx and cy viewport cells. n ≥ 1. */
export declare const HeatCellSchema: z.ZodObject<{
    cx: z.ZodNumber;
    cy: z.ZodNumber;
    n: z.ZodNumber;
}, z.core.$strict>;
export type HeatCell = z.infer<typeof HeatCellSchema>;
/** One cell of a section: band = the sectionY decile, cx = the column. */
export declare const HeatSectionCellSchema: z.ZodObject<{
    cx: z.ZodNumber;
    band: z.ZodNumber;
    n: z.ZodNumber;
}, z.core.$strict>;
export type HeatSectionCell = z.infer<typeof HeatSectionCellSchema>;
export declare const HeatSectionSchema: z.ZodObject<{
    sectionId: z.ZodString;
    clicks: z.ZodNumber;
    medianYPermille: z.ZodNullable<z.ZodNumber>;
    cells: z.ZodArray<z.ZodObject<{
        cx: z.ZodNumber;
        band: z.ZodNumber;
        n: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type HeatSection = z.infer<typeof HeatSectionSchema>;
/**
 * One section's section.read count on this page in the window (Platform KA 2510). OPTIONAL on the answer: today's engine
 * does not send it, and a reader must show its absence as "not reported", never as "no sections" (unknown is not absent).
 */
export declare const HeatSectionReadSchema: z.ZodObject<{
    sectionId: z.ZodString;
    reads: z.ZodNumber;
}, z.core.$strict>;
export type HeatSectionRead = z.infer<typeof HeatSectionReadSchema>;
export declare const HeatReportResponseSchema: z.ZodObject<{
    tenant: z.ZodString;
    host: z.ZodString;
    path: z.ZodString;
    widthClass: z.ZodEnum<{
        s: "s";
        m: "m";
        l: "l";
        x: "x";
    }>;
    days: z.ZodNumber;
    since: z.ZodString;
    until: z.ZodString;
    grid: z.ZodObject<{
        xColumns: z.ZodNumber;
        docRowPx: z.ZodNumber;
        yCapPx: z.ZodNumber;
        docRows: z.ZodNumber;
        fixedRows: z.ZodNumber;
        sectionBands: z.ZodNumber;
    }, z.core.$strict>;
    pageViews: z.ZodNumber;
    clicks: z.ZodObject<{
        doc: z.ZodNumber;
        fixed: z.ZodNumber;
        section: z.ZodNumber;
    }, z.core.$strict>;
    unreadable: z.ZodNumber;
    doc: z.ZodArray<z.ZodObject<{
        cx: z.ZodNumber;
        cy: z.ZodNumber;
        n: z.ZodNumber;
    }, z.core.$strict>>;
    fixed: z.ZodArray<z.ZodObject<{
        cx: z.ZodNumber;
        cy: z.ZodNumber;
        n: z.ZodNumber;
    }, z.core.$strict>>;
    sections: z.ZodArray<z.ZodObject<{
        sectionId: z.ZodString;
        clicks: z.ZodNumber;
        medianYPermille: z.ZodNullable<z.ZodNumber>;
        cells: z.ZodArray<z.ZodObject<{
            cx: z.ZodNumber;
            band: z.ZodNumber;
            n: z.ZodNumber;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    sectionReads: z.ZodOptional<z.ZodArray<z.ZodObject<{
        sectionId: z.ZodString;
        reads: z.ZodNumber;
    }, z.core.$strict>>>;
}, z.core.$strict>;
export type HeatReportResponse = z.infer<typeof HeatReportResponseSchema>;
//# sourceMappingURL=reports.d.ts.map