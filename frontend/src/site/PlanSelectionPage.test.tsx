import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PlanSelectionPage from "./PlanSelectionPage";
import { PLAN_STORAGE_KEY, readPendingPlan } from "./plans";

/*
 * Build 9.1.2 — plan selection must never activate a paid plan. The backend
 * has no subscription concept yet, so a paid choice is stored as PENDING and
 * nothing else.
 */
const navigateMock = vi.hoisted(() => vi.fn());

vi.mock("../router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("../router")>();
    return { ...actual, navigate: navigateMock };
});

vi.mock("../auth/AuthContext", () => ({
    useAuth: () => ({
        session: null,
        user: { email: "ada@example.com" },
        loading: false,
        recovery: false
    })
}));

beforeEach(() => {
    window.localStorage.clear();
    navigateMock.mockClear();
});

afterEach(cleanup);

describe("Build 9.1.2 — plan selection", () => {

    it("treats Free as the current plan for a new account", () => {
        render(<PlanSelectionPage />);

        expect(screen.getByText("Current")).toBeInTheDocument();
        expect(
            screen.getByRole("button", { name: "Continue with Free" })
        ).toBeInTheDocument();
    });

    it("stores a paid choice as pending and shows no active subscription", () => {
        render(<PlanSelectionPage />);

        fireEvent.click(screen.getByRole("button", { name: "Select Starter" }));

        const stored = readPendingPlan();
        expect(stored).not.toBeNull();
        expect(stored?.planId).toBe("starter");
        expect(stored?.status).toBe("pending");

        /* The status banner must say pending payment, not active. */
        const banner = screen.getByRole("status");
        expect(banner).toHaveTextContent(/pending payment/i);
        expect(banner).toHaveTextContent(/no subscription has been activated/i);
        expect(banner).not.toHaveTextContent(/active/i);
    });

    it("never writes an 'active' status to storage", () => {
        render(<PlanSelectionPage />);

        fireEvent.click(screen.getByRole("button", { name: "Select Pro" }));

        const raw = window.localStorage.getItem(PLAN_STORAGE_KEY) ?? "";
        expect(raw).toContain("\"status\":\"pending\"");
        expect(raw).not.toContain("active");
    });

    it("does not collect payment details", () => {
        const { container } = render(<PlanSelectionPage />);
        expect(container.querySelector('input[type="card"]')).toBeNull();
        expect(container.querySelectorAll("input")).toHaveLength(0);
    });

    it("clears the pending plan and enters the dashboard on Free", () => {
        window.localStorage.setItem(
            PLAN_STORAGE_KEY,
            JSON.stringify({ planId: "starter", status: "pending" })
        );

        render(<PlanSelectionPage />);

        fireEvent.click(screen.getByRole("button", { name: "Continue with Free" }));

        expect(window.localStorage.getItem(PLAN_STORAGE_KEY)).toBeNull();
        expect(navigateMock).toHaveBeenCalledWith("/app");
    });

    it("ignores a corrupted stored value", () => {
        window.localStorage.setItem(PLAN_STORAGE_KEY, "{not json");
        expect(readPendingPlan()).toBeNull();

        window.localStorage.setItem(
            PLAN_STORAGE_KEY,
            JSON.stringify({ planId: "enterprise", status: "active" })
        );
        expect(readPendingPlan()).toBeNull();
    });
});
