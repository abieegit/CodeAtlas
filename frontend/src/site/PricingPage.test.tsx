import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import PricingPage from "./pages/PricingPage";
import { PLANS } from "./plans";

afterEach(cleanup);

describe("Build 9.1.2 — pricing copy", () => {

    it("shows exactly three plans with the agreed prices", () => {
        render(<PricingPage />);

        expect(PLANS).toHaveLength(3);

        const prices = PLANS.map((plan) => plan.price);
        expect(prices).toEqual(["$0", "$9.99", "$19.99"]);

        expect(screen.getByRole("heading", { name: "Free" })).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Starter" })).toBeInTheDocument();
        expect(screen.getByRole("heading", { name: "Pro" })).toBeInTheDocument();
    });

    it("renders the Free limits verbatim", () => {
        render(<PricingPage />);

        const free = screen
            .getByRole("heading", { name: "Free" })
            .closest("article") as HTMLElement;

        expect(within(free).getByText("3 repositories/month")).toBeInTheDocument();
        expect(within(free).getByText("10 MB maximum ZIP size")).toBeInTheDocument();
        expect(within(free).getByText("1 repository history")).toBeInTheDocument();
        expect(
            within(free).getByText("Limited Knowledge Graph/NLP and reports")
        ).toBeInTheDocument();
    });

    it("renders the Starter limits verbatim", () => {
        render(<PricingPage />);

        const starter = screen
            .getByRole("heading", { name: "Starter" })
            .closest("article") as HTMLElement;

        expect(within(starter).getByText("5 repositories/month")).toBeInTheDocument();
        expect(
            within(starter).getByText("Higher ZIP size limit than Free")
        ).toBeInTheDocument();
        expect(
            within(starter).getByText(
                "Full NLP, function analysis, reports and Coremation"
            )
        ).toBeInTheDocument();
    });

    it("labels the Pro plan's token limit as subject to provider limits", () => {
        render(<PricingPage />);

        const pro = screen
            .getByRole("heading", { name: "Pro" })
            .closest("article") as HTMLElement;

        expect(within(pro).getByText("Full product features")).toBeInTheDocument();
        expect(
            within(pro).getByText("User-provided Groq API key")
        ).toBeInTheDocument();
        expect(
            within(pro).getByText(
                "Maximum application-configured token limits, subject to provider limits"
            )
        ).toBeInTheDocument();
    });

    it("states that payment is not enabled and never claims an active paid plan", () => {
        render(<PricingPage />);

        expect(
            screen.getByText(/payment is not enabled yet/i)
        ).toBeInTheDocument();

        /* No plan is described as active/purchased/subscribed. */
        expect(screen.queryByText(/subscription is active/i)).toBeNull();
        expect(screen.queryByText(/you are subscribed/i)).toBeNull();
    });

    it("never claims unlimited AI usage", () => {
        render(<PricingPage />);
        expect(
            screen.getByText(/no plan offers unlimited ai usage/i)
        ).toBeInTheDocument();
    });
});
