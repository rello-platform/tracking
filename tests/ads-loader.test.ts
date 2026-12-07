/**
 * The ads loader body `/t/a.v1.js` (DESIGN-TRACKING-S12-ADS-LAYER §3.1, §3.2, §3.5, §8 Rev 3).
 * The engine decides per request WHETHER to serve it (that decision is the engine half's);
 * the package owns WHAT is served, so its bytes are reviewed and size-tested here:
 * - a no-tag answer is about 60 bytes that calls `window.__rt&&__rt.ads("<reason>")`;
 * - a served loader calls `__rt.ads("served")` before writing any tag, sets Google consent mode's
 *   default before `config`, writes the Meta Pixel and the Google tag with their ids, and fires
 *   PageView only; a browser reporting GPC gets all four consent types denied and no Meta Pixel;
 * - ≤ 2 KB gzip (§3.5), with every id checked so a config value can never become code.
 */
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { ADS_LOADER_GZIP_LIMIT_BYTES, ADS_REASONS, ADS_VENDOR_HOSTNAMES, GA4_MEASUREMENT_ID_RE, adsLoaderScript, adsNoTagScript } from "../src/index";

const META = "123456789012345";
const GOOGLE = "G-ABC123XYZ9";
const AW = "AW-18597975465";
const GA4 = "G-7QK2M4XW1Z";

function run(src: string, opts: { gpc?: boolean; noRt?: boolean } = {}) {
  const log: string[] = [];
  const appended: string[] = [];
  const window: Record<string, unknown> = { navigator: { globalPrivacyControl: opts.gpc === true } };
  if (!opts.noRt) window.__rt = { ads: (r: string) => log.push(`ads:${r}`) };
  const document = {
    createElement: () => ({ src: "", async: false }),
    head: { appendChild: (s: { src: string }) => (appended.push(s.src), log.push(`script:${s.src}`), s) },
  };
  window.window = window;
  window.document = document;
  vm.runInNewContext(src, window);
  const dl = (window.dataLayer as IArguments[] | undefined)?.map((a) => Array.from(a)) ?? [];
  const fbq = window.fbq as { queue?: IArguments[] } | undefined;
  return { log, appended, dl, fbq: fbq?.queue?.map((a) => Array.from(a)) ?? null, window };
}

describe("the no-tag answer", () => {
  test.each(ADS_REASONS.filter((r) => r !== "served"))("%s: a ~60-byte script that reports the reason once", (reason) => {
    const src = adsNoTagScript(reason);
    expect(src).toBe(`window.__rt&&__rt.ads("${reason}")`);
    expect(src.length).toBeLessThanOrEqual(64);
    expect(run(src).log).toEqual([`ads:${reason}`]);
  });
  test("with no s.js on the page (no __rt) it does nothing and throws nothing", () => {
    expect(() => run(adsNoTagScript("switch_off"), { noRt: true })).not.toThrow();
  });
  test.each(["served", "gpc_client", "", 'x");alert(1);("'])("refuses %j: never a reason outside the list, never 'served' with no tags", (r) => {
    expect(() => adsNoTagScript(r as never)).toThrow(RangeError);
  });
});

describe("the served loader", () => {
  test("reports 'served' before writing any tag; consent default before config; PageView only", () => {
    const h = run(adsLoaderScript({ metaPixelId: META, googleTagId: GOOGLE }));
    expect(h.log[0]).toBe("ads:served");
    expect(h.appended.sort()).toEqual(["https://connect.facebook.net/en_US/fbevents.js", `https://www.googletagmanager.com/gtag/js?id=${GOOGLE}`]);
    const cmds = h.dl.map((a) => a.slice(0, 2).map(String).join(" "));
    expect(cmds.indexOf("consent default")).toBe(0);
    expect(cmds.indexOf(`config ${GOOGLE}`)).toBeGreaterThan(0);
    expect(h.dl[0]![2]).toEqual({ ad_storage: "granted", analytics_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" });
    expect(h.fbq).toEqual([["init", META], ["track", "PageView"]]);
  });
  test("GPC reported by the browser: neither vendor's script is written, nothing queued, reported as gpc_header, never served (KA 2865: Google follows Meta)", () => {
    const h = run(adsLoaderScript({ metaPixelId: META, googleTagId: GOOGLE }), { gpc: true });
    expect(h.appended).toEqual([]);
    expect(h.dl).toEqual([]);
    expect(h.fbq).toBeNull();
    expect(h.window.gtag).toBeUndefined();
    expect(h.log).toEqual(["ads:gpc_header"]);
    expect(h.log).not.toContain("ads:served");
  });
  test("GPC reported by the browser, one vendor configured: same outcome for Google alone and for Meta alone", () => {
    for (const cfg of [{ googleTagId: GOOGLE }, { metaPixelId: META }]) {
      const h = run(adsLoaderScript(cfg), { gpc: true });
      expect(h.appended).toEqual([]);
      expect(h.dl).toEqual([]);
      expect(h.log).toEqual(["ads:gpc_header"]);
    }
  });
  test("GPC reported by the browser: the page makes no request to either vendor's host (script, pixel or image)", () => {
    const requests: string[] = [];
    const window: Record<string, unknown> = { navigator: { globalPrivacyControl: true }, __rt: { ads: () => undefined } };
    window.window = window;
    window.fetch = (u: string) => (requests.push(String(u)), Promise.resolve());
    window.XMLHttpRequest = function () { return { open: (_m: string, u: string) => requests.push(String(u)), send: () => undefined }; };
    window.Image = function () { const o = {} as { src?: string }; Object.defineProperty(o, "src", { set: (v: string) => requests.push(String(v)) }); return o; };
    window.document = { createElement: () => ({}), head: { appendChild: (s: { src?: string }) => (requests.push(String(s.src)), s) } };
    vm.runInNewContext(adsLoaderScript({ metaPixelId: META, googleTagId: GOOGLE }), window);
    expect(requests).toEqual([]);
  });
  test("a browser that does not report GPC (flag false, absent, or not exactly true) still gets the full loader", () => {
    for (const nav of [{ globalPrivacyControl: false }, {}, { globalPrivacyControl: "true" }, { globalPrivacyControl: 1 }]) {
      const log: string[] = [];
      const appended: string[] = [];
      const window: Record<string, unknown> = { navigator: nav, __rt: { ads: (r: string) => log.push(`ads:${r}`) } };
      window.window = window;
      window.document = { createElement: () => ({ src: "" }), head: { appendChild: (s: { src: string }) => (appended.push(s.src), s) } };
      vm.runInNewContext(adsLoaderScript({ metaPixelId: META, googleTagId: GOOGLE }), window);
      expect(log).toEqual(["ads:served"]);
      expect(appended).toHaveLength(2);
    }
  });
  test("with GPC and no __rt on the page the loader still writes nothing and throws nothing", () => {
    const h = run(adsLoaderScript({ metaPixelId: META, googleTagId: GOOGLE }), { gpc: true, noRt: true });
    expect(h.appended).toEqual([]);
    expect(h.dl).toEqual([]);
  });
  test("only the vendors configured are written", () => {
    expect(run(adsLoaderScript({ googleTagId: GOOGLE })).appended).toEqual([`https://www.googletagmanager.com/gtag/js?id=${GOOGLE}`]);
    const m = run(adsLoaderScript({ metaPixelId: META }));
    expect(m.appended).toEqual(["https://connect.facebook.net/en_US/fbevents.js"]);
    expect(m.dl).toEqual([]);
  });
  test("a second loader on the same page does not re-bootstrap the Meta Pixel", () => {
    const src = adsLoaderScript({ metaPixelId: META });
    const h = run(src);
    vm.runInNewContext(src, h.window);
    expect(h.appended).toHaveLength(1);
  });
  test.each([
    ["no vendor at all", {}],
    ["a Meta id with a quote", { metaPixelId: '1234567"+alert(1)+"' }],
    ["a Meta id that is not digits", { metaPixelId: "abc12345" }],
    ["a Google id in lower case", { googleTagId: "g-abc123" }],
    ["a Google id with a script break", { googleTagId: "G-ABC</script>" }],
    ["a Google id with an unknown prefix", { googleTagId: "UA-1234567-1" }],
  ])("refuses %s (a config value can never become code)", (_l, cfg) => {
    expect(() => adsLoaderScript(cfg as never)).toThrow(RangeError);
  });
  test(`≤ 2 KB gzip with every id at its longest, GA4 included (§3.5)`, () => {
    const src = adsLoaderScript({ metaPixelId: "9".repeat(20), googleTagId: `AW-${"Z".repeat(20)}`, ga4MeasurementId: `G-${"Z".repeat(20)}` });
    const gz = gzipSync(Buffer.from(src), { level: 9 }).length;
    expect(gz, `a.v1.js is ${gz} B gzip`).toBeLessThanOrEqual(ADS_LOADER_GZIP_LIMIT_BYTES);
  });
  test(`≤ 2 KB gzip with both vendors at their longest ids (§3.5)`, () => {
    const src = adsLoaderScript({ metaPixelId: "9".repeat(20), googleTagId: `AW-${"Z".repeat(20)}` });
    const gz = gzipSync(Buffer.from(src), { level: 9 }).length;
    expect(ADS_LOADER_GZIP_LIMIT_BYTES).toBe(2048);
    expect(gz, `a.v1.js is ${gz} B gzip`).toBeLessThanOrEqual(ADS_LOADER_GZIP_LIMIT_BYTES);
  });
  test("the vendor hostname list names the two vendors the loader writes", () => {
    const src = adsLoaderScript({ metaPixelId: META, googleTagId: GOOGLE });
    expect(ADS_VENDOR_HOSTNAMES.filter((h) => src.includes(h)).sort()).toEqual(["connect.facebook.net", "www.googletagmanager.com"]);
  });
});

describe("GA4 beside the Google Ads tag (Platform KA prompt 3028: one gtag.js, one more config)", () => {
  test("AW + GA4 + Meta: ONE gtag.js load, consent default first, then config AW and config GA4; Meta as before", () => {
    const h = run(adsLoaderScript({ metaPixelId: META, googleTagId: AW, ga4MeasurementId: GA4 }));
    expect(h.log[0]).toBe("ads:served");
    const gtagLoads = h.appended.filter((u) => u.startsWith("https://www.googletagmanager.com/gtag/js"));
    expect(gtagLoads).toEqual([`https://www.googletagmanager.com/gtag/js?id=${AW}`]);
    const cmds = h.dl.map((a) => a.slice(0, 2).map(String).join(" "));
    expect(cmds[0]).toBe("consent default");
    expect(cmds.filter((c) => c.startsWith("config "))).toEqual([`config ${AW}`, `config ${GA4}`]);
    expect(h.fbq).toEqual([["init", META], ["track", "PageView"]]);
  });
  test("GA4 only (no Meta, no AW): only gtag.js with the GA4 id, consent default then config GA4, no Meta", () => {
    const h = run(adsLoaderScript({ ga4MeasurementId: GA4 }));
    expect(h.log).toEqual(["ads:served", `script:https://www.googletagmanager.com/gtag/js?id=${GA4}`]);
    expect(h.appended).toEqual([`https://www.googletagmanager.com/gtag/js?id=${GA4}`]);
    const cmds = h.dl.map((a) => a.slice(0, 2).map(String).join(" "));
    expect(cmds).toEqual(["consent default", `js ${String(h.dl[1]![1])}`, `config ${GA4}`]);
    expect(h.fbq).toBeNull();
    expect(h.window.fbq).toBeUndefined();
  });
  test("Meta + GA4 (no AW): one gtag.js with the GA4 id, plus the Meta Pixel", () => {
    const h = run(adsLoaderScript({ metaPixelId: META, ga4MeasurementId: GA4 }));
    expect(h.appended.sort()).toEqual(["https://connect.facebook.net/en_US/fbevents.js", `https://www.googletagmanager.com/gtag/js?id=${GA4}`]);
    expect(h.dl.filter((a) => a[0] === "config").map((a) => a[1])).toEqual([GA4]);
  });
  test("a GA4 id equal to the Google tag id is configured once", () => {
    const h = run(adsLoaderScript({ googleTagId: GA4, ga4MeasurementId: GA4 }));
    expect(h.dl.filter((a) => a[0] === "config").map((a) => a[1])).toEqual([GA4]);
    expect(h.appended).toHaveLength(1);
  });
  test("GPC reported by the browser: GA4 is not written either (no gtag.js, nothing queued), gpc_header", () => {
    for (const cfg of [{ ga4MeasurementId: GA4 }, { googleTagId: AW, ga4MeasurementId: GA4, metaPixelId: META }]) {
      const h = run(adsLoaderScript(cfg), { gpc: true });
      expect(h.appended).toEqual([]);
      expect(h.dl).toEqual([]);
      expect(h.window.gtag).toBeUndefined();
      expect(h.log).toEqual(["ads:gpc_header"]);
    }
  });
  test.each([
    ["an AW id in the GA4 field", "AW-18597975465"],
    ["a GT container id", "GT-ABCD1234"],
    ["lower case", "g-7qk2m4xw1z"],
    ["a UA property", "UA-1234567-1"],
    ["a script break", 'G-ABCD"+alert(1)+"'],
    ["too short", "G-ABC"],
    ["too long", `G-${"A".repeat(21)}`],
    ["empty", ""],
  ])("refuses a GA4 id that is %s (never written into the script)", (_l, id) => {
    expect(GA4_MEASUREMENT_ID_RE.test(id)).toBe(false);
    expect(() => adsLoaderScript({ ga4MeasurementId: id })).toThrow(RangeError);
    expect(() => adsLoaderScript({ googleTagId: AW, ga4MeasurementId: id })).toThrow(RangeError);
  });
  test("GA4_MEASUREMENT_ID_RE takes a real-shaped measurement id", () => {
    for (const id of [GA4, "G-ABCD", `G-${"9".repeat(20)}`]) expect(GA4_MEASUREMENT_ID_RE.test(id)).toBe(true);
  });
  test("without a GA4 id the served bytes are exactly 0.13.0's (the three live hosts get the same loader)", () => {
    // 0.13.0's body for AW + Meta, pinned so this release cannot change what a host with no GA4 id is served.
    const want = `(function(w,d){try{var gpc=!!(w.navigator&&w.navigator.globalPrivacyControl===true);if(gpc){w.__rt&&w.__rt.ads("gpc_header");return}w.__rt&&w.__rt.ads("served");w.dataLayer=w.dataLayer||[];var gt=w.gtag=w.gtag||function(){w.dataLayer.push(arguments)};gt("consent","default",{ad_storage:"granted",analytics_storage:"granted",ad_user_data:"granted",ad_personalization:"granted"});gt("js",new Date);gt("config","${AW}");var s=d.createElement("script");s.async=!0;s.src="https://www.googletagmanager.com/gtag/js?id=${AW}";d.head.appendChild(s);if(!w.fbq){var n=w.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!w._fbq)w._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];var s=d.createElement("script");s.async=!0;s.src="https://connect.facebook.net/en_US/fbevents.js";d.head.appendChild(s);}w.fbq("init","${META}");w.fbq("track","PageView")}catch(e){}})(window,document);`;
    expect(adsLoaderScript({ metaPixelId: META, googleTagId: AW })).toBe(want);
  });
});
