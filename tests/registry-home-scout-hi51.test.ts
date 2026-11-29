// HOME INSIGHT HI-51 (spec RELLO-HOME-INSIGHT/_SPEC-FEATURE.md HI-51, part B H-24): one Home Scout page template.
//
//   "/home/email/confirm"   the homeowner's resubscribe confirmation page (The-Home-Scout
//                           src/app/(owner)/[agentSlug]/home/email/confirm/page.tsx). It is an owner page under
//                           [agentSlug], so v0.8.0's rule (registry-spokes-s10-v080) covers it: every page.tsx under
//                           (owner)/[agentSlug]/**, route groups and the agent segment dropped. Home Scout's own guard
//                           (agent-pages-tracking-tag) refuses an agent page whose template is not registered here.
//
// What these pin: the template is registered for home-scout, just after "/home/auth" (the other session-less /home
// page); it fits the grammar; it matches itself in both matchers (first match wins; no earlier template can take it,
// and "/home" and "/home/auth" still match themselves); a spoke_public page.view carrying it is accepted for
// home-scout and for no other app; and nothing else in any registry changed against v0.9.0.
import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { APP_SLUGS, type AppSlug } from "@rello-platform/slugs";
import { EVENT_SCHEMAS, FEATURES, ROUTES, ROUTE_TEMPLATE_GRAMMAR, matchRoute } from "../src/index";
import { matchTemplate } from "../src/script/core";
import { common } from "./fixtures";

const HOME_SCOUT = APP_SLUGS[5] satisfies "home-scout";
const CONFIRM = "/home/email/confirm";

const h16 = (list: readonly string[]) => createHash("sha256").update(JSON.stringify(list)).digest("hex").slice(0, 16);

/** Every app's v0.9.0 ROUTES and FEATURES, [length, first 16 hex of sha256(JSON)], read from v0.9.0's dist at e5e652f. */
const V090_ROUTES: Record<AppSlug, readonly [number, string]> = {
  arive: [0, "4f53cda18c2baa0c"],
  rello: [22, "4f935e05d7b59ca7"],
  "harvest-home": [2, "86f6b71abfcb24a4"],
  "home-ready": [21, "2021923485067f8b"],
  "home-stretch": [34, "e7cc6553e3a56f32"],
  "home-scout": [47, "8a6956bd5e2dcf8e"],
  "market-intel": [9, "6c6e723e244137a7"],
  "newsletter-studio": [3, "2fc946737b8d1c5c"],
  "the-oven": [22, "1e861b793a26429e"],
  "the-drumbeat": [10, "e98e2ab2e4dfbad8"],
  "open-house-hub": [2, "35cd9ebf58b226b9"],
  "pathfinder-pro": [12, "3f3957840c5e61d8"],
  "prequal-pro": [0, "4f53cda18c2baa0c"],
} as Record<AppSlug, readonly [number, string]>;
const V090_FEATURES: Record<AppSlug, readonly [number, string]> = {
  arive: [0, "4f53cda18c2baa0c"],
  rello: [11, "5026b2a266d25559"],
  "harvest-home": [33, "4d8719e1e751b612"],
  "home-ready": [33, "fe5252a63854d0a4"],
  "home-stretch": [32, "bc1dd1f915b0ccf8"],
  "home-scout": [10, "991673f8b7f1a111"],
  "market-intel": [31, "34150043a763ef14"],
  "newsletter-studio": [33, "bfcf0caf4efd37ab"],
  "the-oven": [12, "5e1ade81a946358b"],
  "the-drumbeat": [33, "19e03850508681eb"],
  "open-house-hub": [31, "8d73f256b352c094"],
  "pathfinder-pro": [121, "1835f28c4f34ff30"],
  "prequal-pro": [0, "4f53cda18c2baa0c"],
} as Record<AppSlug, readonly [number, string]>;

const pageView = (app: AppSlug, path: string) =>
  EVENT_SCHEMAS["page.view"].safeParse({ name: "page.view", ...common({ app, surface: "spoke_public", tenantId: "tenant-1" }), path, pageType: "other" });

describe("HI-51: /home/email/confirm is a home-scout page template", () => {
  test("registered for home-scout, exactly once, just after /home/auth", () => {
    const hs = ROUTES[HOME_SCOUT] as readonly string[];
    expect(hs.filter((t) => t === CONFIRM)).toEqual([CONFIRM]);
    expect(hs[hs.indexOf("/home/auth") + 1]).toBe(CONFIRM);
    expect(hs).toHaveLength(48);
  });

  test("fits the grammar and matches itself in both matchers; /home and /home/auth still match themselves", () => {
    expect(CONFIRM).toMatch(ROUTE_TEMPLATE_GRAMMAR);
    const hs = ROUTES[HOME_SCOUT];
    for (const t of [CONFIRM, "/home", "/home/auth"]) {
      expect(matchRoute(t, hs), t).toBe(t);
      expect(matchTemplate(t, hs), t).toBe(t);
    }
    expect(matchRoute("/home/email", hs)).toBeUndefined();
    expect(matchRoute("/home/email/confirm/x", hs)).toBeUndefined();
  });

  test("a spoke_public page.view with it as the path is accepted for home-scout only", () => {
    expect(pageView(HOME_SCOUT, CONFIRM).success).toBe(true);
    for (const app of APP_SLUGS) {
      if (app === HOME_SCOUT) continue;
      expect(pageView(app, CONFIRM).success, app).toBe(false);
    }
  });
});

describe("HI-51 changes nothing else (against v0.9.0)", () => {
  test("home-scout without the new template is v0.9.0's list; every other app's ROUTES is byte-identical", () => {
    for (const app of APP_SLUGS) {
      const list = app === HOME_SCOUT ? ROUTES[app].filter((t) => t !== CONFIRM) : ROUTES[app];
      expect([list.length, h16(list)], app).toEqual([...V090_ROUTES[app]]);
    }
  });

  test("every app's FEATURES is byte-identical", () => {
    for (const app of APP_SLUGS) expect([FEATURES[app].length, h16(FEATURES[app])], app).toEqual([...V090_FEATURES[app]]);
  });
});
