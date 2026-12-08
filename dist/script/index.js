/**
 * Browser entry for the page script (plan §4). Built to `dist/script/s.js` as a
 * minified IIFE with no imports at runtime; served same-origin at `/t/s.v<maj>.<min>.js`
 * and included as `<script defer src="/t/s.v1.0.js" data-surface="marketing"></script>`.
 *
 * Attributes on the script tag:
 * - `data-surface`: marketing | tenant_site | spoke_public | in_app (default marketing).
 * - `data-routes`: on spoke_public / in_app, the app's registered route templates,
 *   space-separated. The path sent is the matched template, never the URL; with no
 *   match no path is sent (§3.2).
 *
 * On spoke_public the script sends only `page.view` (on load and on an in-page route
 * change): no scroll, section, click or pagehide listener is installed (§3.3 item 4).
 *
 * s.v1.3 (HEATMAPS H4, design §B limit 1 and §C.5): `__rt.h` beside `__rt.ads`, `/t/h.v1.js` appended
 * in the same idle callback as `/t/a.v1.js`, and one depth check right after the first view.
 *
 * s.v1.4 (Platform KA 3085, design a3-3083 §2a): the cross-site hop's link decorator, below (GD-4505: window bubble,
 * href back on the next task).
 */
import { createTransport, matchTemplate } from "./core.js";
import { HOP_HOSTS } from "./hop-hosts.js";
const PAGE_TYPES = "home feature pricing compare integrations about blog article contact legal signup listing portal app other".split(" ");
const SLUG = /^[a-z0-9-]{1,64}$/;
/** S12 design §5.1: the four ad-click keys and their value shape (the same as AD_CLICK_KEYS / AD_CLICK_VALUE in ../ads.ts; a test pins them equal). */
const AD_KEYS = "gclid gbraid wbraid fbclid".split(" ");
const AD_VALUE = /^[A-Za-z0-9._-]{8,512}$/;
/** A loader reason's shape; the edge checks it against ADS_REASONS. */
const REASON = /^[a-z_]{1,32}$/;
/** Every callback the script installs runs through this: tracking never throws into the page (GD-2739). */
const safe = (f) => (...a) => {
    try {
        f(...a);
    }
    catch {
        /* the page never knows */
    }
};
(() => {
    try {
        const w = window;
        const d = document;
        const tag = d.currentScript;
        const surface = tag?.dataset.surface || "marketing";
        const templated = surface === "spoke_public" || surface === "in_app";
        const routes = (tag?.dataset.routes || "").split(" ").filter(Boolean);
        const published = surface === "marketing" || surface === "tenant_site";
        // Plan §3.3 item 4 (GD-3035): pages a tenant's clients use send page.view and nothing else, so on
        // spoke_public none of the scroll / section / click / pagehide listeners below is installed.
        const full = surface !== "spoke_public";
        let st;
        try {
            st = w.localStorage;
        }
        catch {
            st = undefined;
        }
        const gpc = navigator.globalPrivacyControl === true;
        const rnd = () => (w.crypto?.randomUUID ? w.crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36));
        // S12 design §8 Rev 3 reach block: one pageId per document load, never per SPA route change.
        const pageId = rnd();
        let nav = "load";
        const t = createTransport({
            now: () => Date.now(),
            setTimeout: (f, ms) => w.setTimeout(f, ms),
            clearTimeout: (id) => w.clearTimeout(id),
            fetch: w.fetch ? (u, i) => w.fetch(u, i) : undefined,
            sendBeacon: navigator.sendBeacon ? (u, b) => navigator.sendBeacon(u, b) : undefined,
            storage: st,
            random: rnd,
            gpc,
        });
        const pathNow = () => {
            const p = location.pathname.slice(0, 512);
            return templated ? matchTemplate(p, routes) : p;
        };
        const withPath = (e) => {
            const p = pathNow();
            if (p !== undefined)
                e.path = p;
            return e;
        };
        let marks = {};
        let visibleMs = 0;
        let visibleSince = d.visibilityState === "visible" ? Date.now() : 0;
        const view = safe(() => {
            marks = {};
            const meta = d.querySelector('meta[name="rello:page-type"]')?.content || "";
            const e = { name: "page.view", pageType: PAGE_TYPES.includes(meta) ? meta : "other" };
            if (published) {
                if (d.title)
                    e.title = d.title.slice(0, 120);
                e.pageId = pageId;
                e.nav = nav;
            }
            nav = "spa";
            t.push(withPath(e));
        });
        // scroll.depth at 25/50/75/100 crossings
        const onScroll = safe(() => {
            const h = d.documentElement.scrollHeight;
            if (!h)
                return;
            const pct = ((w.scrollY + w.innerHeight) / h) * 100;
            for (const depth of [25, 50, 75, 100]) {
                if (pct >= depth && !marks[depth]) {
                    marks[depth] = 1;
                    t.push(withPath({ name: "scroll.depth", depth }));
                }
            }
        });
        // section.read: a [data-section] at least 50 % visible for at least 4 s, once per page
        const read = {};
        const waits = new Map();
        if (full && "IntersectionObserver" in w) {
            const io = new IntersectionObserver(safe((entries) => {
                for (const en of entries) {
                    const el = en?.target;
                    if (!el || !el.dataset)
                        continue;
                    const id = el.dataset.section || "";
                    if (!SLUG.test(id) || read[id])
                        continue;
                    if (en.intersectionRatio >= 0.5) {
                        if (!waits.has(el)) {
                            waits.set(el, w.setTimeout(safe(() => {
                                read[id] = 1;
                                const e = { name: "section.read", sectionId: id };
                                const topic = el.dataset.topic || "";
                                if (SLUG.test(topic))
                                    e.topic = topic;
                                t.push(withPath(e));
                            }), 4000));
                        }
                    }
                    else if (waits.has(el)) {
                        w.clearTimeout(waits.get(el));
                        waits.delete(el);
                    }
                }
            }), { threshold: [0, 0.5] });
            d.querySelectorAll("[data-section]").forEach((el) => io.observe(el));
        }
        // cta.click and widget.use: attributes only, never a value or text
        if (full)
            d.addEventListener("click", safe((ev) => {
                const el = ev.target instanceof Element ? ev.target : null;
                const cta = el?.closest("[data-cta]");
                if (cta && SLUG.test(cta.dataset.cta || "")) {
                    const e = { name: "cta.click", ctaId: cta.dataset.cta };
                    const a = cta.closest("a");
                    if (a && a.host && a.host !== location.host)
                        e.destHost = a.hostname.toLowerCase();
                    t.push(withPath(e));
                }
                const wd = el?.closest("[data-widget]");
                if (wd && SLUG.test(wd.dataset.widget || "")) {
                    const act = wd.dataset.widgetAction || "";
                    t.push(withPath({ name: "widget.use", widgetId: wd.dataset.widget, action: ["change", "submit"].includes(act) ? act : "open" }));
                }
            }), true);
        // s.v1.4 (Platform KA 3085, design a3-3083 §2a): the cross-site hop. A primary click or keyboard activation (Enter
        // dispatches a click) of a link to ANOTHER of our hosts (https, on HOP_HOSTS, generated from the engine's HOST_MAP)
        // goes through this host's /t/x?u=<the link>: the engine carries who clicked across and lands on the same URL.
        // Published pages only, never with GPC. Left alone: a modified or non-primary click, a download link, a target other
        // than _self, a canceled click, any other host or a port, and a page whose own host is not on the list. Any error
        // leaves the original href (`safe`).
        // GD-4505 (KA 3087): the href is changed only for the end of this one dispatch. The listener is on WINDOW (bubble),
        // the last stop of a click, so every element and document handler has run and a click they canceled is never
        // touched; the original href is put back on the next task, after the browser has read it, so a window listener that
        // runs after this one and cancels leaves the link as it was, and the next click on it (a ctrl-click) is unchanged.
        if (published && !gpc && HOP_HOSTS.includes(location.host))
            w.addEventListener("click", safe((ev) => {
                // A target with no closest() (not an element) throws into `safe`: the link is left alone.
                const a = ev.target.closest("a");
                if (a && !(ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) && !a.hasAttribute("download") && !a.target.replace("_self", "")) {
                    // The link's own URL parts (HTMLHyperlinkElementUtils): an href that is not a URL reads ":" and "", left alone.
                    const o = a.href;
                    if (a.protocol == "https:" && a.host != location.host && HOP_HOSTS.includes(a.host)) {
                        a.href = "/t/x?u=" + encodeURIComponent(o);
                        w.setTimeout(() => (a.href = o));
                    }
                }
            }));
        const add = safe((src) => {
            const s = d.createElement("script");
            s.src = src;
            d.head.appendChild(s);
        });
        // HEATMAPS §C.5: the heat capture loads in the same idle callback as the ads loader.
        const loader = () => {
            add("/t/a.v1.js");
            add("/t/h.v1.js");
        };
        const idle = safe(() => {
            if (w.requestIdleCallback)
                w.requestIdleCallback(loader);
            else
                w.setTimeout(loader, 1);
        });
        // In-app route changes count as views: every pushState, and a replaceState that changes the
        // path. The native call runs first and OUTSIDE any catch, so an error it throws reaches the
        // page's caller unchanged; only the tracking that follows is guarded (GD-2739).
        let lastPath = location.pathname;
        const onNav = safe((always) => {
            const p = location.pathname;
            if (always || p !== lastPath)
                view();
            lastPath = p;
        });
        const wrap = (k) => {
            const native = history[k];
            if (typeof native !== "function")
                return;
            history[k] = function (...args) {
                const r = native.apply(this, args);
                onNav(k === "pushState");
                return r;
            };
        };
        wrap("pushState");
        wrap("replaceState");
        w.addEventListener("popstate", () => onNav(true));
        if (full)
            w.addEventListener("scroll", onScroll, { passive: true });
        d.addEventListener("visibilitychange", safe(() => {
            if (d.visibilityState === "hidden") {
                if (visibleSince)
                    visibleMs += Date.now() - visibleSince;
                visibleSince = 0;
                t.flush(true);
            }
            else
                visibleSince = Date.now();
        }));
        if (full)
            w.addEventListener("pagehide", safe(() => {
                if (visibleSince)
                    visibleMs += Date.now() - visibleSince;
                visibleSince = 0;
                t.push(withPath({ name: "page.leave", activeMs: Math.min(Math.round(visibleMs), 3_600_000) }));
                t.flush(true);
            }));
        // S12 design §3.4: ads run only on published pages (Rello's marketing pages and a host's own
        // tenant site), never on client portals (spoke_public) or in-app screens.
        if (published) {
            // S12 design §5.1 Rev 3: the ad-click keys ride on this page's first batch (the page.view below
            // sends it at once). No other query key is read. A bad value is dropped on its own.
            safe(() => {
                const q = new URLSearchParams(location.search);
                const params = [];
                for (const key of AD_KEYS) {
                    const value = q.get(key);
                    if (value && AD_VALUE.test(value))
                        params.push({ key, value });
                }
                if (params.length)
                    t.push({ name: "landing.adclick", pageId, params });
            })();
            // S12 design §8 Rev 3: the loader reports its decision; one ads.decision per pageId, later calls ignored.
            let told = 0;
            w.__rt = {
                ads: safe((reason) => {
                    if (!told && typeof reason == "string" && REASON.test(reason)) {
                        told = 1;
                        t.push({ name: "ads.decision", pageId, reason });
                    }
                }),
                // HEATMAPS §C.5: /t/h.v1.js hands each click here, so it rides this transport (timer, rt_q,
                // retries, b/v) with this load's pageId; the name and pageId are set here, never by the caller.
                h: safe((o) => t.push(withPath({ ...o, name: "heat.click", pageId }))),
            };
            // S12 design §3.1 (Rev 2: no GPC skip): the ads loader, once per document, after load and an
            // idle callback. The edge decides what it holds.
            if (d.readyState == "complete")
                idle();
            else
                w.addEventListener("load", idle);
        }
        view();
        // HEATMAPS §B limit 1: content above the fold sends its crossings at load, and a page that fits
        // the screen sends 100 (only where the scroll listener runs; spoke_public sends page.view only).
        if (full)
            onScroll();
        t.retryParked();
    }
    catch {
        /* the page never knows */
    }
})();
