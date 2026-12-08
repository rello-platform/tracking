/**
 * s.v1.4, the cross-site hop's link decorator (Platform KA prompt 3085; design a3-3083 §2a, KA ruling 3082).
 *
 * On a published page (marketing / tenant_site) of one of our hosts, a primary click or keyboard activation of a link to
 * ANOTHER of our hosts (https, host on HOP_HOSTS, generated from the engine's HOST_MAP) has its href set, just in time, to
 * this host's `/t/x?u=<the link>`; the engine carries who clicked across. Left alone: a modified click (meta, ctrl, shift,
 * alt), a non-primary button, a download link, a target other than _self, a click the page already handled, a host not on
 * the list, the same host, http, a page whose own host is not on the list, spoke_public, and GPC. Any error leaves the
 * original href and never reaches the page.
 *
 * Runs the SHIPPED bundle (dist/script/s.js, rebuilt from src by `npm test`) in a VM, as tests/script-surface.test.ts does.
 * Red-first: on a checkout without the decorator every "decorated" test fails by its href assertion.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import { describe, expect, test } from "vitest";

const SRC = readFileSync("dist/script/s.js", "utf8");
const A = "pathfinder-pro.app";
const B = "hellorallyroo.com";

type Listener = (ev: unknown) => void;

class Element {
  parent: Element | null = null;
  dataset: Record<string, string> = {};
  constructor(public tag: string) {}
  closest(sel: string): Element | null {
    if (sel === "a" && this.tag === "a") return this;
    return this.parent ? this.parent.closest(sel) : null;
  }
}
class Anchor extends Element {
  attrs: Record<string, string> = {};
  target = "";
  constructor(public href: string, attrs: Record<string, string> = {}) {
    super("a");
    this.attrs = attrs;
    if (attrs.target !== undefined) this.target = attrs.target;
  }
  hasAttribute(n: string) {
    return Object.hasOwn(this.attrs, n);
  }
  // HTMLHyperlinkElementUtils, as a browser gives them: parsed from href; an href that is not a URL reads ":" and "".
  private part(k: "protocol" | "host") {
    try {
      return new URL(this.href)[k];
    } catch {
      return k == "protocol" ? ":" : "";
    }
  }
  get protocol() {
    return this.part("protocol");
  }
  get host() {
    return this.part("host");
  }
}

function boot(o: { surface?: string; host?: string; gpc?: boolean; windowCancelsFirst?: boolean } = {}) {
  const docL: Record<string, Listener[]> = {};
  const winL: Record<string, Listener[]> = {};
  // GD-4505: a page's window listener registered BEFORE the script loads, which cancels every click.
  if (o.windowCancelsFirst) winL.click = [cancel];
  const timers: Array<() => void> = [];
  /** Where the browser went: the link's href read at the end of dispatch of a click no listener canceled. */
  const navs: string[] = [];
  const on = (m: Record<string, Listener[]>) => (k: string, f: Listener) => void (m[k] ??= []).push(f);
  const document = {
    currentScript: { dataset: { surface: o.surface ?? "marketing" } },
    visibilityState: "visible",
    title: "Go",
    readyState: "interactive",
    createElement: (tag: string) => ({ tag, src: "" }),
    head: { appendChild: (el: unknown) => el },
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: on(docL),
    documentElement: { scrollHeight: 1000 },
  };
  const window = {
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    setTimeout: (f: () => void) => timers.push(f),
    clearTimeout: () => {},
    fetch: () => Promise.resolve({ ok: true, status: 204 }),
    crypto: { randomUUID: () => "id-1" },
    addEventListener: on(winL),
    scrollY: 0,
    innerHeight: 600,
    requestIdleCallback: () => {},
  };
  const host = o.host ?? A;
  const location = { pathname: "/go/launch/", search: "", host, hostname: host };
  const navigator = { sendBeacon: () => true, ...(o.gpc ? { globalPrivacyControl: true } : {}) };
  vm.runInNewContext(SRC, { window, document, history: { pushState() {}, replaceState() {} }, location, navigator, Element, URL, URLSearchParams, console });
  const read = (el: Element) => {
    try {
      return (el.closest?.("a") as Anchor | null)?.href ?? "<no link>";
    } catch {
      return "<href unreadable>";
    }
  };
  /**
   * One click as a browser dispatches it: the bubble path's document listeners, then window's (GD-4505), each whatever
   * another did (the script's own must never throw, GD-2739). Then the link's activation behaviour: if no listener
   * canceled the click, the browser reads the href NOW and follows it (recorded in `navs`). Only then do the timers set
   * during the dispatch run (a later task). Returns the href the activation read, i.e. where the click goes.
   */
  const click = (a: Element, ev: Record<string, unknown> = {}) => {
    const e = { target: a, button: 0, detail: 1, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, defaultPrevented: false, ...ev };
    (docL.click ?? []).forEach((f) => f(e));
    (winL.click ?? []).forEach((f) => f(e));
    const at = read(a);
    if (!e.defaultPrevented) navs.push(at);
    timers.splice(0).forEach((f) => f());
    return at;
  };
  return { click, docL, winL, navs };
}
/** A page handler that cancels the click (a router, a modal, a consent banner). */
const cancel: Listener = (ev) => void ((ev as { defaultPrevented: boolean }).defaultPrevented = true);
/** One that cancels only the first click it sees (a modal shown once), so the next click on the link is the page's own. */
const cancelOnce = (): Listener => {
  let n = 0;
  return (ev) => void (n++ || cancel(ev));
};
const hop = (u: string) => `/t/x?u=${encodeURIComponent(u)}`;

describe("s.v1.4 the hop decorator: a primary click on a link to ANOTHER of our hosts goes through this host's /t/x", () => {
  test("HOP-1 a primary click on https://hellorallyroo.com/pricing/ from pathfinder-pro.app → /t/x?u=<the link>", () => {
    const h = boot();
    expect(h.click(new Anchor(`https://${B}/pricing/?plan=pro#top`))).toBe(hop(`https://${B}/pricing/?plan=pro#top`));
  });

  test("HOP-2 keyboard activation (Enter: a click with detail 0) is decorated too; a click on a child of the link too", () => {
    const h = boot();
    expect(h.click(new Anchor(`https://${B}/`), { detail: 0 })).toBe(hop(`https://${B}/`));
    const a = new Anchor(`https://${B}/pricing/`);
    const span = new Element("span");
    span.parent = a;
    expect(h.click(span)).toBe(hop(`https://${B}/pricing/`));
  });

  test("HOP-3 target=_self is decorated; the other two marketing hosts are on the list", () => {
    const h = boot();
    expect(h.click(new Anchor(`https://${B}/`, { target: "_self" }))).toBe(hop(`https://${B}/`));
    expect(h.click(new Anchor(`https://hellorello.app/x`))).toBe(hop(`https://hellorello.app/x`));
    const fromB = boot({ host: B });
    expect(fromB.click(new Anchor(`https://${A}/pricing/`))).toBe(hop(`https://${A}/pricing/`));
  });
});

describe("s.v1.4 the hop decorator leaves the link alone", () => {
  const U = `https://${B}/pricing/`;
  test("HOP-4 a modified click (meta, ctrl, shift, alt) or a non-primary button", () => {
    const h = boot();
    for (const ev of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { button: 2 }]) {
      expect(h.click(new Anchor(U), ev), JSON.stringify(ev)).toBe(U);
    }
  });

  test("HOP-5 a download link, a target other than _self, a click the page already handled", () => {
    const h = boot();
    expect(h.click(new Anchor(U, { download: "" }))).toBe(U);
    for (const target of ["_blank", "_top", "_parent", "pricing-frame"]) expect(h.click(new Anchor(U, { target })), target).toBe(U);
    expect(h.click(new Anchor(U), { defaultPrevented: true })).toBe(U);
  });

  test("HOP-6 a host not on the list, the same host, http, a page whose own host is not ours", () => {
    const h = boot();
    for (const u of ["https://evil.test/pricing/", `https://www.${B}/`, `https://${B}.evil.test/`, `https://${A}/pricing/`, `http://${B}/pricing/`, "mailto:x@example.test", "/pricing/"]) {
      expect(h.click(new Anchor(u)), u).toBe(u);
    }
    expect(boot({ host: "tenant-site.example.test" }).click(new Anchor(U))).toBe(U);
    expect(boot({ host: "homeready.app" }).click(new Anchor(U))).toBe(U);
  });

  test("HOP-7 GPC (navigator.globalPrivacyControl) → never decorated", () => {
    expect(boot({ gpc: true }).click(new Anchor(U))).toBe(U);
  });

  test("HOP-8 spoke_public and in_app pages → never decorated", () => {
    expect(boot({ surface: "spoke_public" }).click(new Anchor(U))).toBe(U);
    expect(boot({ surface: "in_app" }).click(new Anchor(U))).toBe(U);
  });

  test("HOP-9 any error leaves the original href and never reaches the page", () => {
    const h = boot();
    expect(h.click(new Anchor("https://[::1"))).toBe("https://[::1");
    const throwing = new Anchor(U);
    Object.defineProperty(throwing, "href", { get: () => { throw new Error("boom"); }, set: () => { throw new Error("set"); } });
    expect(() => h.click(throwing)).not.toThrow();
    const noSet = new Anchor(U);
    let value = U;
    Object.defineProperty(noSet, "href", { get: () => value, set: () => { throw new Error("read-only"); } });
    expect(() => h.click(noSet)).not.toThrow();
    expect(value).toBe(U);
    expect(() => h.click(new Element("div"))).not.toThrow();
    expect(() => h.click({ nope: 1 } as unknown as Element)).not.toThrow();
  });
});

describe("GD-4505: a click canceled after the script's listener leaves the link exactly as it was", () => {
  const U = `https://${B}/pricing/?plan=pro#top`;

  test("HOP-12 (the auditor's case) a document handler that runs after the script's cancels the click → the href is never changed, nothing is followed, and the next ctrl-click on the same link opens the original address", () => {
    const h = boot();
    const a = new Anchor(U);
    h.docL.click!.push(cancelOnce());
    h.click(a);
    expect(a.href).toBe(U);
    expect(h.navs).toEqual([]);
    expect(h.click(a, { ctrlKey: true })).toBe(U);
    expect(h.navs).toEqual([U]);
  });

  test("HOP-13 a window listener added after the script's cancels the click → once the click has finished dispatching the href is the original again, and a ctrl-click then opens the original address", () => {
    const h = boot();
    const a = new Anchor(U);
    (h.winL.click ??= []).push(cancelOnce());
    h.click(a);
    expect(h.navs).toEqual([]);
    expect(a.href).toBe(U);
    expect(h.click(a, { ctrlKey: true })).toBe(U);
    expect(h.navs).toEqual([U]);
  });

  test("HOP-14 a window listener registered before the script loads cancels the click → the href is never changed", () => {
    const h = boot({ windowCancelsFirst: true });
    const a = new Anchor(U);
    let seen = "";
    h.winL.click!.push(() => void (seen = a.href)); // the href any later listener reads during this dispatch
    h.click(a);
    expect(seen).toBe(U);
    expect(a.href).toBe(U);
    expect(h.navs).toEqual([]);
  });

  test("HOP-15 not canceled → the browser goes through this host's /t/x, and the link holds the original href again afterwards (Back from the next page, a second click with ctrl)", () => {
    const h = boot();
    const a = new Anchor(U);
    expect(h.click(a)).toBe(hop(U));
    expect(h.navs).toEqual([hop(U)]);
    expect(a.href).toBe(U);
    expect(h.click(a, { ctrlKey: true })).toBe(U);
    expect(h.click(a)).toBe(hop(U)); // the next plain click hops again
    expect(h.navs).toEqual([hop(U), U, hop(U)]);
  });
});

describe("HOP_HOSTS: generated from the engine's HOST_MAP at release (scripts/hop-hosts.mjs)", () => {
  const ENGINE_JSONC = `{
  // a comment with "quotes" and a // inside
  "name": "tracking-engine", /* block */
  "routes": [{ "pattern": "hellorello.app/t/*" }],
  "vars": {
    "HOST_MAP": "{\\"hellorello.app\\":{\\"tenantId\\":\\"t\\",\\"app\\":\\"rello\\",\\"surface\\":\\"marketing\\"},\\"pathfinder-pro.app\\":{\\"tenantId\\":\\"t\\",\\"app\\":\\"pathfinder-pro\\",\\"surface\\":\\"marketing\\"},\\"homeready.app\\":{\\"tenantId\\":\\"t\\",\\"app\\":\\"home-ready\\",\\"surface\\":\\"spoke_public\\"},\\"hellorallyroo.com\\":{\\"tenantId\\":\\"t\\",\\"app\\":\\"rello\\",\\"surface\\":\\"marketing\\"}}",
  },
  "env": { "preview": { "vars": { "HOST_MAP": "{\\"localhost\\":{\\"tenantId\\":\\"t\\",\\"app\\":\\"rello\\",\\"surface\\":\\"marketing\\"}}" } } }
}`;

  test("HOP-10 the generator keeps every non-spoke_public production host, sorted, and the committed file and the bundle carry exactly that", () => {
    const dir = mkdtempSync(join(tmpdir(), "hop-hosts-"));
    try {
      const cfg = join(dir, "wrangler.jsonc");
      writeFileSync(cfg, ENGINE_JSONC);
      expect(existsSync("scripts/hop-hosts.mjs")).toBe(true);
      // --check against the committed file: the fixture holds production's three marketing hosts, so it is current.
      execFileSync("node", ["scripts/hop-hosts.mjs", cfg, "--check"], { stdio: "pipe" });
      const committed = readFileSync("src/script/hop-hosts.ts", "utf8");
      expect(committed).toContain('["hellorallyroo.com","hellorello.app","pathfinder-pro.app"]');
      for (const h of ["hellorallyroo.com", "hellorello.app", "pathfinder-pro.app"]) expect(SRC).toContain(`"${h}"`);
      expect(SRC).not.toContain("homeready.app");
      expect(SRC).not.toContain("localhost");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("HOP-11 --check refuses a stale list (a host added to HOST_MAP but not regenerated)", () => {
    const dir = mkdtempSync(join(tmpdir(), "hop-hosts-"));
    try {
      const cfg = join(dir, "wrangler.jsonc");
      writeFileSync(cfg, ENGINE_JSONC.replace('\\"hellorallyroo.com\\":{', '\\"newsite.app\\":{\\"tenantId\\":\\"t\\",\\"app\\":\\"rello\\",\\"surface\\":\\"marketing\\"},\\"hellorallyroo.com\\":{'));
      expect(existsSync("scripts/hop-hosts.mjs")).toBe(true);
      let code = 0;
      let stderr = "";
      try {
        execFileSync("node", ["scripts/hop-hosts.mjs", cfg, "--check"], { stdio: "pipe" });
      } catch (err) {
        code = (err as { status?: number }).status ?? -1;
        stderr = String((err as { stderr?: Buffer }).stderr ?? "");
      }
      expect(code).toBe(1);
      expect(stderr).toContain("STALE");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
