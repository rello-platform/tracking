/**
 * The body of `/t/h.v1.js`: click positions for the heat map, never content
 * (DESIGN-TRACKING-HEATMAPS-261129 §C.1, §C.3, §C.4, §C.5). Built by scripts/build-script.mjs to
 * `dist/script/h.js` and exported as `heatScript` (src/heat-script.ts, generated from that file).
 *
 * The page script (s.v1.3) appends it in the same idle callback after `load` that appends the ads
 * loader, and only on the published surfaces (marketing, tenant_site), which are the only pages with
 * `window.__rt`. Each click is handed to `__rt.h`, which adds the name `heat.click`, this load's
 * `pageId` and the path, and sends it through the page script's own transport.
 *
 * - One capture-phase, passive click listener; trusted clicks only (`ev.isTrusted`), so a synthetic
 *   `.click()` from page code is ignored.
 * - The fixed layer: the target or one of its ancestors, at most 32 elements read (the target first),
 *   is `position: fixed` or `sticky`, or is `dialog[open]`. Then x and y are permilles of the
 *   VIEWPORT, with no docHeight and no section (§C.3).
 * - Otherwise the doc layer: x a permille of the document's scroll width, y px from the document top
 *   (never past docHeight), docHeight, and the nearest `[data-section]`'s id with sectionY (a
 *   permille of that section's box) when the id is an allow-listed slug.
 * - widthClass by viewport width: < 640 s, 640–1023 m, 1024–1439 l, ≥ 1440 x.
 * - At most 50 per page load (one pageId per document load). Nothing is stored: no cookie, no
 *   localStorage. Nothing is read from the element but its computed position, its open dialog
 *   state, its section id and its box: never its text, value, href, id, class or a selector.
 * - Every number is a bounded integer whatever the page reports (0, NaN, Infinity), and nothing is
 *   ever thrown into the page.
 */
export {};
//# sourceMappingURL=heat.d.ts.map