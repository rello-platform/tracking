(() => {
    try {
        const w = window;
        const d = document;
        let n = 0;
        /** A bounded integer in [0, m]: NaN and anything ≤ 0 become 0, Infinity becomes m. */
        const cap = (v, m) => (v > 0 ? Math.min(m, Math.round(v)) : 0);
        d.addEventListener("click", (ev) => {
            try {
                const rt = w.__rt;
                const t = ev.target;
                if (!ev.isTrusted || n >= 50 || !rt || typeof rt.h != "function" || !(t instanceof Element))
                    return;
                const de = d.documentElement;
                const iw = w.innerWidth;
                let fixed = false;
                let el = t;
                for (let i = 0; el && el != de && i < 32 && !fixed; i++, el = el.parentElement) {
                    const p = getComputedStyle(el).position;
                    fixed = p == "fixed" || p == "sticky" || el.matches("dialog[open]");
                }
                const o = {
                    widthClass: iw < 640 ? "s" : iw < 1024 ? "m" : iw < 1440 ? "l" : "x",
                    layer: "fixed",
                    x: cap((ev.clientX / iw) * 1000, 1000),
                    y: cap((ev.clientY / w.innerHeight) * 1000, 1000),
                };
                if (!fixed) {
                    const h = cap(de.scrollHeight, 32767) || 1;
                    const s = t.closest("[data-section]");
                    const id = (s && s.dataset.section) || "";
                    o.layer = "doc";
                    o.x = cap(((ev.clientX + w.scrollX) / (de.scrollWidth || iw)) * 1000, 1000);
                    o.y = Math.min(cap(ev.clientY + w.scrollY, 32767), h);
                    o.docHeight = h;
                    if (s && /^[a-z0-9-]{1,64}$/.test(id)) {
                        const r = s.getBoundingClientRect();
                        o.sectionId = id;
                        o.sectionY = cap(((ev.clientY - r.top) / r.height) * 1000, 1000);
                    }
                }
                n++;
                rt.h(o);
            }
            catch {
                /* the page never knows */
            }
        }, { capture: true, passive: true });
    }
    catch {
        /* the page never knows */
    }
})();
export {};
