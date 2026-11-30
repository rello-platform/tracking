/**
 * HEATMAPS H4: the /t/h.v1.js body (`heatScript`, built by scripts/build-script.mjs from
 * src/script/heat.ts to dist/script/h.js; DESIGN-TRACKING-HEATMAPS-261129 §C.1, §C.3, §C.4, §C.5).
 *
 * Runs the SHIPPED body in a VM over a small fake DOM and asserts:
 * - one capture-phase, passive click listener; trusted clicks only;
 * - a click inside position fixed/sticky or dialog[open] → layer fixed, x and y permilles of the
 *   viewport, no docHeight and no section; the ancestor walk stops after 32 elements;
 * - otherwise layer doc: x a permille of the document width, y px from the top, docHeight, and the
 *   nearest [data-section]'s id + sectionY when that id is an allow-listed slug;
 * - widthClass by viewport width; at most 50 per page load; nothing stored; nothing thrown;
 * - no text, href, class, id or value in any event (a property test over random DOMs);
 * - ≤ HEAT_GZIP_LIMIT_BYTES (1,024 B) gzip-9.
 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { gzipSync } from "node:zlib";
import { describe, expect, test } from "vitest";
import { HEAT_GZIP_LIMIT_BYTES, HEAT_LAYERS, HEAT_WIDTH_CLASSES, checkScriptSize, heatScript, parseEvent } from "../src/index";
import { common } from "./fixtures";

type Heat = Record<string, unknown>;
type Click = { isTrusted?: boolean; target: unknown; clientX: number; clientY: number };

/** A minimal element: only what h.js may read, plus the content it must never read. */
class El {
  parentElement: El | null = null;
  readonly attrs: Record<string, string>;
  // Content a capture must never send. Upper case and spaces, so it can never pass as a slug.
  textContent = "SECRET TEXT 4111 1111";
  href = "https://evil.test/?q=SECRET";
  className = "SECRET-CLASS btn";
  id = "SECRET_ID";
  value = "SECRET VALUE";
  constructor(
    readonly tag: string,
    attrs: Record<string, string> = {},
    readonly position = "static",
    readonly rect = { top: 0, height: 100 },
  ) {
    this.attrs = attrs;
  }
  get dataset(): Record<string, string | undefined> {
    return { section: this.attrs["data-section"] };
  }
  matches(sel: string): boolean {
    if (sel !== "dialog[open]") throw new Error(`unexpected selector ${sel}`);
    return this.tag === "dialog" && "open" in this.attrs;
  }
  closest(sel: string): El | null {
    if (sel !== "[data-section]") throw new Error(`unexpected selector ${sel}`);
    for (let e: El | null = this; e; e = e.parentElement) if ("data-section" in e.attrs) return e;
    return null;
  }
  getBoundingClientRect() {
    return this.rect;
  }
  add(child: El): El {
    child.parentElement = this;
    return child;
  }
}

/** A chain root → … → leaf, `depth` elements below `root`; returns the leaf. */
const chain = (root: El, depth: number): El => {
  let el = root;
  for (let i = 0; i < depth; i++) el = el.add(new El("div"));
  return el;
};

function boot(opts: { innerWidth?: number; innerHeight?: number; scrollX?: number; scrollY?: number; scrollWidth?: number; scrollHeight?: number; rt?: "none" | "noh" | "ok"; styleThrows?: boolean } = {}) {
  const sent: Heat[] = [];
  const listeners: Array<{ type: string; f: (ev: Click) => void; opts: unknown }> = [];
  const touched: string[] = [];
  let styleReads = 0;
  const window: Record<string, unknown> = {
    innerWidth: opts.innerWidth ?? 1280,
    innerHeight: opts.innerHeight ?? 800,
    scrollX: opts.scrollX ?? 0,
    scrollY: opts.scrollY ?? 0,
  };
  if (opts.rt !== "none") window.__rt = opts.rt === "noh" ? { ads: () => undefined } : { h: (o: Heat) => sent.push(o) };
  const ctx: Record<string, unknown> = { window, Element: El, Math };
  // Storage is watched both as window.<k> and as a bare global.
  for (const k of ["localStorage", "sessionStorage", "indexedDB"]) {
    Object.defineProperty(window, k, { get: () => (touched.push(k), undefined) });
    Object.defineProperty(ctx, k, { get: () => (touched.push(`global ${k}`), undefined) });
  }
  const document: Record<string, unknown> = {
    documentElement: { scrollWidth: opts.scrollWidth ?? 1280, scrollHeight: opts.scrollHeight ?? 4000 },
    addEventListener: (type: string, f: (ev: Click) => void, o: unknown) => listeners.push({ type, f, opts: o }),
  };
  Object.defineProperty(document, "cookie", { get: () => (touched.push("cookie:get"), ""), set: () => touched.push("cookie:set") });
  const getComputedStyle = (el: El) => {
    styleReads++;
    if (opts.styleThrows) throw new Error("style read blew up");
    return { position: el.position };
  };
  window.window = window;
  ctx.document = document;
  ctx.getComputedStyle = getComputedStyle;
  vm.runInNewContext(heatScript, ctx);
  const click = (target: unknown, clientX = 100, clientY = 100, isTrusted = true) => {
    for (const l of listeners) if (l.type === "click") l.f({ isTrusted, target, clientX, clientY });
  };
  return { sent, listeners, click, touched, styleReads: () => styleReads };
}

/** Every event h.js sends, with the fields s.js and the edge add, must pass the stored schema. */
const stored = (o: Heat) => parseEvent({ name: "heat.click", ...common(), path: "/pricing", pageId: "pg_1", ...o });

describe("the body", () => {
  test("heatScript is the built dist/script/h.js, byte for byte", () => {
    expect(heatScript).toBe(readFileSync("dist/script/h.js", "utf8"));
  });
  test(`it is within HEAT_GZIP_LIMIT_BYTES (${1024} B gzip-9), and a body over the limit fails`, () => {
    expect(HEAT_GZIP_LIMIT_BYTES).toBe(1024);
    const gz = (b: Buffer) => gzipSync(b, { level: 9 }).length;
    const r = checkScriptSize(gz(Buffer.from(heatScript)), HEAT_GZIP_LIMIT_BYTES);
    expect(r.ok, `h.js is ${r.gzipBytes} B gzip, limit ${r.limit}`).toBe(true);
    let seed = 7;
    const noise = Array.from({ length: 2000 }, () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), String.fromCharCode(33 + (seed % 90)))).join("");
    expect(checkScriptSize(gz(Buffer.from(heatScript + `/*${noise}*/`)), HEAT_GZIP_LIMIT_BYTES).ok).toBe(false);
  });
  test("no import, no zod, no network of its own: it sends only through __rt.h", () => {
    expect(heatScript).not.toMatch(/\bimport\s*[({"']|\brequire\(/);
    expect(heatScript).not.toMatch(/zod|https?:\/\/|fetch|sendBeacon|XMLHttpRequest|WebSocket/i);
    expect(heatScript.startsWith("(()=>{") || heatScript.startsWith('"use strict";(()=>{')).toBe(true);
  });
  test("one click listener, capture phase and passive", () => {
    const h = boot();
    expect(h.listeners.map((l) => [l.type, l.opts])).toEqual([["click", { capture: true, passive: true }]]);
  });
  test("it stores nothing: no cookie, no localStorage, no sessionStorage, no indexedDB", () => {
    const h = boot();
    const root = new El("main", { "data-section": "pricing" });
    for (let i = 0; i < 60; i++) h.click(chain(root, i % 5), i, i);
    expect(h.sent.length).toBe(50);
    expect(h.touched).toEqual([]);
  });
});

describe("layer fixed: position fixed / sticky or dialog[open] (§C.3)", () => {
  test("a fixed-header click → layer fixed, x and y permilles of the viewport, no docHeight, no section", () => {
    const h = boot({ innerWidth: 1280, innerHeight: 800, scrollY: 2400 });
    const header = new El("header", { "data-section": "pricing" }, "fixed");
    h.click(chain(header, 3), 640, 40);
    expect(h.sent).toEqual([{ widthClass: "l", layer: "fixed", x: 500, y: 50 }]);
    expect(stored(h.sent[0]!).ok).toBe(true);
  });
  test("a sticky bar is the fixed layer too", () => {
    const h = boot({ innerWidth: 400, innerHeight: 800 });
    h.click(chain(new El("nav", {}, "sticky"), 2), 100, 760);
    expect(h.sent).toEqual([{ widthClass: "s", layer: "fixed", x: 250, y: 950 }]);
  });
  test("a click inside dialog[open] → layer fixed; a closed dialog is not", () => {
    const h = boot();
    h.click(chain(new El("dialog", { open: "" }), 4), 640, 400);
    h.click(chain(new El("dialog"), 4), 640, 400);
    expect(h.sent.map((e) => e.layer)).toEqual(["fixed", "doc"]);
  });
  test("a 40-deep fixed ancestor: the walk stops at 32 elements, so the click is on the doc layer", () => {
    const h = boot();
    h.click(chain(new El("div", {}, "fixed"), 40), 640, 400);
    expect(h.sent.map((e) => e.layer)).toEqual(["doc"]);
    expect(h.styleReads()).toBe(32);
  });
  test("the cap's edge: the 32nd element is read (fixed), the 33rd is not (doc)", () => {
    const h = boot();
    h.click(chain(new El("div", {}, "fixed"), 31), 640, 400);
    h.click(chain(new El("div", {}, "fixed"), 32), 640, 400);
    expect(h.sent.map((e) => e.layer)).toEqual(["fixed", "doc"]);
  });
});

describe("layer doc (§C.1, §C.2)", () => {
  test("x is a permille of the document width, y px from the top, with docHeight", () => {
    const h = boot({ innerWidth: 1280, scrollX: 0, scrollY: 1000, scrollWidth: 1280, scrollHeight: 4000 });
    h.click(chain(new El("main"), 2), 320, 300);
    expect(h.sent).toEqual([{ widthClass: "l", layer: "doc", x: 250, y: 1300, docHeight: 4000 }]);
    expect(stored(h.sent[0]!).ok).toBe(true);
  });
  test("a section click: the nearest [data-section]'s id and sectionY, a permille of that section's box", () => {
    const h = boot({ scrollY: 500 });
    const section = new El("section", { "data-section": "pricing" }, "static", { top: 100, height: 400 });
    h.click(chain(section, 6), 640, 260);
    expect(h.sent).toEqual([{ widthClass: "l", layer: "doc", x: 500, y: 760, docHeight: 4000, sectionId: "pricing", sectionY: 400 }]);
    expect(stored(h.sent[0]!).ok).toBe(true);
  });
  test("a [data-section] whose id is not an allow-listed slug sends no section", () => {
    const h = boot();
    h.click(chain(new El("section", { "data-section": "Pricing Table" }), 2), 640, 260);
    expect(h.sent[0]).not.toHaveProperty("sectionId");
    expect(h.sent[0]).not.toHaveProperty("sectionY");
  });
  test("y never passes docHeight, and every number stays a bounded integer on a degenerate page", () => {
    const h = boot({ innerWidth: 0, innerHeight: 0, scrollWidth: 0, scrollHeight: 0, scrollY: 99999 });
    h.click(chain(new El("section", { "data-section": "a" }, "static", { top: 0, height: 0 }), 1), 5, 5);
    h.click(chain(new El("div", {}, "fixed"), 1), 0, 0);
    expect(h.sent).toHaveLength(2);
    for (const e of h.sent) expect(stored(e).ok, JSON.stringify(e)).toBe(true);
  });
});

describe("widthClass, the cap, trusted clicks only", () => {
  test.each([
    [320, "s"], [639, "s"], [640, "m"], [1023, "m"], [1024, "l"], [1439, "l"], [1440, "x"], [2560, "x"],
  ])("viewport %i px → %s", (innerWidth, wc) => {
    const h = boot({ innerWidth, scrollWidth: innerWidth });
    h.click(new El("p"), 10, 10);
    expect(h.sent[0]!.widthClass).toBe(wc);
  });
  test("the 51st click is dropped: at most 50 per page load", () => {
    const h = boot();
    for (let i = 0; i < 51; i++) h.click(new El("p"), 10 + i, 10);
    expect(h.sent).toHaveLength(50);
    expect(h.sent[49]!.x).toBe(Math.round(((10 + 49) / 1280) * 1000));
  });
  test("isTrusted false (a synthetic .click() from page code) is ignored", () => {
    const h = boot();
    h.click(new El("button"), 10, 10, false);
    expect(h.sent).toEqual([]);
    h.click(new El("button"), 10, 10, true);
    expect(h.sent).toHaveLength(1);
  });
  test("no __rt, or __rt with no h (a page not on the published surfaces): nothing sent, nothing thrown", () => {
    for (const rt of ["none", "noh"] as const) {
      const h = boot({ rt });
      expect(() => h.click(new El("p"))).not.toThrow();
      expect(h.sent).toEqual([]);
    }
  });
  test("a target that is not an Element (a text node) is ignored", () => {
    const h = boot();
    h.click({ nodeType: 3 });
    expect(h.sent).toEqual([]);
  });
  test("it never throws into the page: a style read that throws sends nothing and escapes nothing", () => {
    const h = boot({ styleThrows: true });
    expect(() => h.click(new El("p"))).not.toThrow();
    expect(h.sent).toEqual([]);
  });
});

describe("no text, href, class, id or value in any event (property test over random DOMs)", () => {
  test("600 random trees and clicks: only C.1's keys, only numbers / enums / allow-listed slugs, no content", () => {
    let seed = 20261130;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31), seed / 2 ** 31);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)]!;
    const SECTION_IDS = ["pricing", "hero", "faq-2", "Pricing Table", "x".repeat(65), "<b>", "SECRET", ""];
    const ALLOWED = new Set(["widthClass", "layer", "x", "y", "docHeight", "sectionId", "sectionY"]);
    const all: Heat[] = [];
    for (let n = 0; n < 600; n++) {
      const h = boot({
        innerWidth: Math.floor(rnd() * 2600),
        innerHeight: Math.floor(rnd() * 1400),
        scrollX: Math.floor(rnd() * 50),
        scrollY: Math.floor(rnd() * 40000),
        scrollWidth: Math.floor(rnd() * 3000),
        scrollHeight: Math.floor(rnd() * 50000),
      });
      let el = new El(pick(["html", "body", "div"]));
      const depth = Math.floor(rnd() * 45);
      for (let i = 0; i < depth; i++) {
        const attrs: Record<string, string> = {};
        if (rnd() < 0.15) attrs["data-section"] = pick(SECTION_IDS);
        if (rnd() < 0.05) attrs.open = "";
        el = el.add(new El(pick(["div", "section", "a", "button", "input", "dialog", "span"]), attrs, pick(["static", "static", "static", "relative", "fixed", "sticky", "absolute"]), { top: Math.floor(rnd() * 3000) - 1500, height: Math.floor(rnd() * 2000) }));
      }
      h.click(el, Math.floor(rnd() * 3000) - 100, Math.floor(rnd() * 1600) - 100, rnd() < 0.9);
      all.push(...h.sent);
    }
    expect(all.length).toBeGreaterThan(400);
    const json = JSON.stringify(all);
    expect(json).not.toMatch(/SECRET|evil|4111|btn|<b>/);
    for (const e of all) {
      expect(Object.keys(e).filter((k) => !ALLOWED.has(k)), JSON.stringify(e)).toEqual([]);
      expect(HEAT_WIDTH_CLASSES).toContain(e.widthClass);
      expect(HEAT_LAYERS).toContain(e.layer);
      for (const [k, v] of Object.entries(e)) {
        if (k === "sectionId") expect(v).toMatch(/^[a-z0-9-]{1,64}$/);
        else if (k !== "widthClass" && k !== "layer") expect(Number.isInteger(v), `${k}=${String(v)}`).toBe(true);
      }
      expect(stored(e).ok, JSON.stringify(e)).toBe(true);
    }
    // Both layers and both section outcomes were exercised, so the property is not vacuous.
    expect(new Set(all.map((e) => e.layer))).toEqual(new Set(["doc", "fixed"]));
    expect(all.some((e) => "sectionId" in e)).toBe(true);
    expect(all.some((e) => e.layer === "doc" && !("sectionId" in e))).toBe(true);
  });
});
