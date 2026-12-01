/**
 * @rello-platform/tracking — the platform tracking vocabulary (PLATFORM-TRACKING-SYSTEM S1).
 *
 * - `EVENT_NAMES`, `EVENT_SCHEMAS`, `parseEvent`: the 13 stored events, each `.strict()` (plan §3; heat.click 13th).
 * - `FEATURES`, `ROUTES`, `matchRoute`: the reviewed per-app registries (§3.1–§3.3).
 * - `findUnboundedStrings`, `findNonStrictObjects`, `checkScriptSize`: the package guards (§3.3, §4).
 * - `@rello-platform/tracking/redirect`: the pure `/t/c` redirect (§2.4).
 * - `@rello-platform/tracking/script`: the built page script (§4).
 * - S12b (ads): the client events `landing.adclick` / `ads.decision`, the ads constants, `adClickParams`,
 *   and the `/t/a.v1.js` body (`adsLoaderScript`, `adsNoTagScript`).
 * - HEATMAPS H4: `heat.click`, the `/t/h.v1.js` body (`heatScript`) and its limit (`HEAT_GZIP_LIMIT_BYTES`).
 * - HEATMAPS H8: the engine's admin report answers as zod schemas + inferred types (`ScrollReportResponseSchema`,
 *   `HeatReportResponseSchema` and their parts; GH-1706), for every reader to parse with instead of a local copy.
 */
export * from "./schemas.js";
export * from "./registry.js";
export * from "./guards.js";
export * from "./ads.js";
export * from "./ads-loader.js";
export * from "./heat-script.js";
export * from "./reports.js";
//# sourceMappingURL=index.d.ts.map