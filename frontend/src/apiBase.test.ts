import { describe, expect, it } from "vitest";

import { resolveApiBase } from "./api";

/*
 * Build 9.1.2 — the API base must stay relative in development (so the Vite
 * proxy keeps working) and become absolute in production via VITE_API_URL.
 */
describe("Build 9.1.2 — API base resolution", () => {

    it("keeps the relative path when VITE_API_URL is unset", () => {
        expect(resolveApiBase(undefined)).toBe("/api");
        expect(resolveApiBase("")).toBe("/api");
        expect(resolveApiBase("   ")).toBe("/api");
    });

    it("prefixes a configured origin with /api", () => {
        expect(resolveApiBase("https://api.example.com")).toBe(
            "https://api.example.com/api"
        );
    });

    it("tolerates a trailing slash", () => {
        expect(resolveApiBase("https://api.example.com/")).toBe(
            "https://api.example.com/api"
        );
        expect(resolveApiBase("https://api.example.com///")).toBe(
            "https://api.example.com/api"
        );
    });

    it("trims surrounding whitespace", () => {
        expect(resolveApiBase("  https://api.example.com  ")).toBe(
            "https://api.example.com/api"
        );
    });
});
