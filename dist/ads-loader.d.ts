/**
 * The body of `/t/a.v1.js` (DESIGN-TRACKING-S12-ADS-LAYER §3.1, §3.2, §3.5, §8 Rev 3 reach block).
 *
 * The engine decides per request WHETHER a page gets tags (switch, host owner, region, GPC header,
 * opt-out, identity, consent: the engine half). This module is WHAT it serves, so the bytes are
 * reviewed and size-tested in the package (§3.5: ≤ 2 KB gzip):
 * - `adsNoTagScript(reason)`: the no-tag answer, `window.__rt&&__rt.ads("<reason>")`, so every
 *   miss is reported back by the page script as `ads.decision` (§8 Rev 3).
 * - `adsLoaderScript({ metaPixelId?, googleTagId?, ga4MeasurementId? })`: the served answer. A browser that reports GPC
 *   on the page (`navigator.globalPrivacyControl === true`, the case where a `Sec-GPC` header was
 *   stripped on the way) gets the same answer as one whose header said so: it reports `gpc_header`
 *   and writes NO vendor script, neither Meta's nor Google's (KA 2865: Google follows Meta; v0.13.0).
 *   Any other browser gets `served` first, then the Google tag with consent mode's default set BEFORE
 *   `config` (§3.2), and the Meta Pixel, each firing PageView only.
 * - GA4 (v0.14.0, Platform KA prompt 3028, Kelly 2026-12-07 "send signals to google analytics"): a Google Analytics 4
 *   measurement id rides the SAME gtag block: one gtag.js load (the Google Ads tag's id when there is one, else the
 *   GA4 id), one consent default, then `config` for the Ads tag and `config` for GA4. It is written only when the
 *   loader is served at all, so it follows exactly the Ads tags' decision (switch, region, GPC header and page flag,
 *   opt-out, identity); a GA4-only config loads only gtag.js, never Meta. A config with no GA4 id gets 0.13.0's
 *   bytes exactly (tested).
 *
 * Every id is checked against its vendor's shape before it is written into the script, so a
 * config value can never become code. A bad id or reason throws a RangeError: the caller (the
 * engine) then serves a no-tag answer, never a broken script. The script itself never throws
 * into the page.
 */
import { type AdsReason } from "./ads.js";
/** §3.5: the loader's own size limit, minified + gzipped. */
export declare const ADS_LOADER_GZIP_LIMIT_BYTES = 2048;
/** The vendor hosts the loader may write. The page script must carry none of them (§3.5). */
export declare const ADS_VENDOR_HOSTNAMES: readonly ["connect.facebook.net", "www.googletagmanager.com", "www.google-analytics.com", "googleads.g.doubleclick.net", "www.googleadservices.com"];
/** A Google Analytics 4 measurement id: `G-` and 4–20 upper-case letters or digits. Exported so the engine's write check is this one. */
export declare const GA4_MEASUREMENT_ID_RE: RegExp;
/** The no-tag answer for `reason` (never `served`: a no-tag answer that said "served" would count a miss as reach). */
export declare function adsNoTagScript(reason: Exclude<AdsReason, "served">): string;
/** The served loader for one host's config. At least one vendor id is required. */
export declare function adsLoaderScript(cfg: {
    metaPixelId?: string;
    googleTagId?: string;
    ga4MeasurementId?: string;
}): string;
//# sourceMappingURL=ads-loader.d.ts.map