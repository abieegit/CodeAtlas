import { describe, expect, it } from "vitest";

import { matchRoute, normalisePath, ROUTES } from "./router";

describe("Build 9.1.2 — router", () => {

    it("resolves every declared route exactly", () => {
        for (const route of ROUTES) {
            expect(matchRoute(route.path).id).toBe(route.id);
        }
    });

    it("normalises trailing slashes and empty paths", () => {
        expect(normalisePath("")).toBe("/");
        expect(normalisePath("/")).toBe("/");
        expect(normalisePath("/features")).toBe("/features");
        expect(normalisePath("/features/")).toBe("/features");
        expect(normalisePath("/features///")).toBe("/features");
    });

    it("ignores query strings and hash fragments", () => {
        expect(normalisePath("/pricing?ref=nav")).toBe("/pricing");
        expect(normalisePath("/docs#quick-start")).toBe("/docs");
        expect(matchRoute("/pricing?utm=x").id).toBe("pricing");
    });

    it("falls back to home for an unknown path", () => {
        expect(matchRoute("/does-not-exist").id).toBe("home");
        expect(matchRoute("/app/settings").id).toBe("home");
    });

    it("declares public pages as public and the dashboard as protected", () => {
        const access = Object.fromEntries(
            ROUTES.map((route) => [route.id, route.access])
        );

        expect(access.home).toBe("public");
        expect(access.features).toBe("public");
        expect(access.pricing).toBe("public");
        expect(access.docs).toBe("public");
        expect(access.about).toBe("public");
        expect(access.login).toBe("public");
        expect(access.signup).toBe("public");
        expect(access["choose-plan"]).toBe("session");
        expect(access.app).toBe("protected");
    });

    it("gives every route a title and description for SEO", () => {
        for (const route of ROUTES) {
            expect(route.title.length).toBeGreaterThan(0);
            expect(route.description.length).toBeGreaterThan(0);
        }
    });
});
