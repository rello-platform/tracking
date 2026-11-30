/**
 * HEATMAPS H4: s.v1.3's changes to the page script (DESIGN-TRACKING-HEATMAPS-261129 §B limit 1, §C.5).
 * Runs the SHIPPED bundle (dist/script/s.js, rebuilt from src by `npm test`) in a VM and asserts:
 * - `__rt.h(o)` sits beside `__rt.ads` on the published surfaces and pushes `heat.click` through the
 *   page script's own transport, with this load's pageId and the path; a page cannot rename it or
 *   change its pageId; spoke_public and in_app get no `__rt` at all;
 * - `/t/h.v1.js` is appended in the SAME idle callback after `load` that appends `/t/a.v1.js`;
 * - one `onScroll()` after the first `view()`: content above the fold sends its crossings at load,
 *   and a page that fits the screen sends 100; spoke_public still sends page.view only.
 */
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, test } from "vitest";
import { parseEvent } from "../src/index";
import { common } from "./fixtures";

const SRC = readFileSync("dist/script/s.js", "utf8");
type Ev = { name: string; [k: string]: unknown };
type Listener = (ev: unknown) => void;

function boot(opts: { surface?: string; scrollHeight?: number; innerHeight?: number; scrollY?: number } = {}) {
  const surface = opts.surface ?? "marketing";
  const winL: Record<string, Listener[]> = {};
  const on = (m: Record<string, Listener[]>) => (k: string, f: Listener) => void (m[k] ??= []).push(f);
  let now = 0;
  let seq = 0;
  const timers = new Map<number, { f: () => void; due: number }>();
  const idles: Array<() => void> = [];
  const advance = async (ms: number) => {
    const end = now + ms;
    for (;;) {
      await new Promise<void>((r) => setImmediate(r));
      const next = [...timers.entries()].filter(([, t]) => t.due <= end).sort((a, b) => a[1].due - b[1].due || a[0] - b[0])[0];
      if (!next) break;
      timers.delete(next[0]);
      now = next[1].due;
      next[1].f();
    }
    now = end;
  };
  const batches: Array<{ events: Ev[] }> = [];
  const take = (body: string) => batches.push(JSON.parse(body));
  const appended: string[] = [];
  const idleOfAppend: number[] = [];
  let idleRun = 0;
  const store = new Map<string, string>();
  const location = { pathname: "/pricing", search: "", host: "example.test" };
  const document = {
    currentScript: { dataset: { surface, routes: "/pricing" } },
    readyState: "interactive",
    visibilityState: "visible",
    title: "Pricing",
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: on({}),
    createElement: (tag: string) => ({ tag, src: "" }),
    head: { appendChild: (el: { tag: string; src: string }) => (appended.push(`${el.tag} ${el.src}`), idleOfAppend.push(idleRun), el) },
    documentElement: { scrollHeight: opts.scrollHeight ?? 1000 },
  };
  const window: Record<string, unknown> = {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    setTimeout: (f: () => void, ms: number) => (timers.set(++seq, { f, due: now + (ms || 0) }), seq),
    clearTimeout: (id: number) => void timers.delete(id),
    fetch: (_u: string, init: { body: string }) => (take(init.body), Promise.resolve({ ok: true, status: 204 })),
    crypto: { randomUUID: () => `id${Math.random().toString(36).slice(2, 12)}` },
    addEventListener: on(winL),
    requestIdleCallback: (f: () => void) => idles.push(f),
    scrollY: opts.scrollY ?? 0,
    innerHeight: opts.innerHeight ?? 600,
  };
  const history = { pushState() {}, replaceState() {} };
  const navigator = { sendBeacon: (_u: string, b: string) => (take(b), true) };
  vm.runInNewContext(SRC, { window, document, history, location, navigator, URLSearchParams, Element: class {}, console });
  return {
    window,
    appended,
    idleOfAppend,
    idles,
    events: () => batches.flatMap((b) => b.events),
    advance,
    load: () => (winL.load ?? []).forEach((f) => f({})),
    runIdle: () => idles.splice(0).forEach((f) => (idleRun++, f())),
    scroll: (y: number) => ((window.scrollY = y), (winL.scroll ?? []).forEach((f) => f({}))),
    rt: () => window.__rt as { ads?: unknown; h?: (o: unknown) => void } | undefined,
  };
}

const depths = (evs: Ev[]) => evs.filter((e) => e.name === "scroll.depth").map((e) => e.depth);

describe("__rt.h: heat.click through the page script's transport (§C.5)", () => {
  test.each(["marketing", "tenant_site"])("%s: __rt.h beside __rt.ads; one call → one heat.click with this load's pageId and the path", async (surface) => {
    const h = boot({ surface });
    expect(typeof h.rt()?.ads).toBe("function");
    expect(typeof h.rt()?.h).toBe("function");
    h.rt()!.h!({ widthClass: "l", layer: "doc", x: 500, y: 1200, docHeight: 3000, sectionId: "pricing", sectionY: 250 });
    await h.advance(6000);
    const view = h.events().find((e) => e.name === "page.view")!;
    const heat = h.events().filter((e) => e.name === "heat.click");
    expect(heat).toEqual([{ name: "heat.click", widthClass: "l", layer: "doc", x: 500, y: 1200, docHeight: 3000, sectionId: "pricing", sectionY: 250, pageId: view.pageId, path: "/pricing" }]);
    expect(parseEvent({ ...common({ surface }), ...heat[0] }).ok).toBe(true);
  });
  test("a caller cannot rename the event or change its pageId", async () => {
    const h = boot();
    h.rt()!.h!({ name: "cta.click", pageId: "forged", widthClass: "s", layer: "fixed", x: 1, y: 2 });
    await h.advance(6000);
    const view = h.events().find((e) => e.name === "page.view")!;
    const heat = h.events().filter((e) => e.name !== "page.view" && e.name !== "scroll.depth");
    expect(heat).toEqual([{ name: "heat.click", pageId: view.pageId, widthClass: "s", layer: "fixed", x: 1, y: 2, path: "/pricing" }]);
  });
  test("a bad argument never throws into the page", () => {
    const h = boot();
    for (const bad of [undefined, null, 7, "x", Symbol("s")]) expect(() => h.rt()!.h!(bad)).not.toThrow();
  });
  test.each(["spoke_public", "in_app"])("%s: no __rt, so no h", (surface) => {
    expect(boot({ surface }).rt()).toBeUndefined();
  });
});

describe("/t/h.v1.js: appended in the same idle callback as /t/a.v1.js (§C.5)", () => {
  test.each(["marketing", "tenant_site"])("%s: nothing before load and idle; then a.v1.js and h.v1.js from ONE idle callback", (surface) => {
    const h = boot({ surface });
    expect(h.appended).toEqual([]);
    h.load();
    expect(h.appended).toEqual([]);
    expect(h.idles).toHaveLength(1);
    h.runIdle();
    expect(h.appended).toEqual(["script /t/a.v1.js", "script /t/h.v1.js"]);
    expect(h.idleOfAppend).toEqual([1, 1]);
  });
  test.each(["spoke_public", "in_app"])("%s: neither is appended", (surface) => {
    const h = boot({ surface });
    h.load();
    h.runIdle();
    expect(h.appended).toEqual([]);
  });
});

describe("the load-time depth check: one onScroll() after the first view() (§B limit 1)", () => {
  test("content above the fold sends its crossings at load, before any scroll: 600 of 1,000 px → 25 and 50", async () => {
    const h = boot({ scrollHeight: 1000, innerHeight: 600 });
    await h.advance(6000);
    expect(h.events().map((e) => e.name)).toEqual(["page.view", "scroll.depth", "scroll.depth"]);
    expect(depths(h.events())).toEqual([25, 50]);
  });
  test("a page that fits the screen sends 100 at load (all four crossings, once)", async () => {
    const h = boot({ scrollHeight: 500, innerHeight: 800 });
    await h.advance(6000);
    expect(depths(h.events())).toEqual([25, 50, 75, 100]);
    h.scroll(0);
    await h.advance(6000);
    expect(depths(h.events())).toEqual([25, 50, 75, 100]);
  });
  test("a later scroll adds only the crossings not yet sent", async () => {
    const h = boot({ scrollHeight: 2000, innerHeight: 600 });
    h.scroll(1400);
    await h.advance(6000);
    expect(depths(h.events())).toEqual([25, 50, 75, 100]);
  });
  test("every crossing sent at load passes the stored schema", async () => {
    const h = boot({ scrollHeight: 500, innerHeight: 800 });
    await h.advance(6000);
    for (const e of h.events()) expect(parseEvent({ ...common(), ...e }).ok, JSON.stringify(e)).toBe(true);
  });
  test("spoke_public still sends page.view only: no load-time crossings", async () => {
    const h = boot({ surface: "spoke_public", scrollHeight: 500, innerHeight: 800 });
    await h.advance(6000);
    expect(h.events().map((e) => e.name)).toEqual(["page.view"]);
  });
});
