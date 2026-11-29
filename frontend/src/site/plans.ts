/*
 * Build 9.1.2 — plan catalogue (display only).
 *
 * These three plans are the agreed product definition. They are NOT yet
 * enforced anywhere: the backend has no subscription, entitlement or usage
 * tables yet, so nothing here grants or restricts anything. This file exists
 * so the public pages and the plan-selection screen describe the plans
 * identically and cannot drift apart.
 *
 * Payments are not implemented. A paid plan can therefore only ever be
 * PENDING here — see PLAN_STORAGE_KEY below.
 */

export type PlanId = "free" | "starter" | "pro";

export interface Plan {
    id: PlanId;
    name: string;
    price: string;
    cadence: string;
    tagline: string;
    /** What the plan includes, in the agreed wording. */
    includes: string[];
    /** Honest caveats shown under the plan. */
    caveats: string[];
    /** True when choosing this plan requires a completed payment. */
    requiresPayment: boolean;
}

export const PLANS: Plan[] = [
    {
        id: "free",
        name: "Free",
        price: "$0",
        cadence: "/month",
        tagline: "For trying CodeAtlas on a single codebase.",
        includes: [
            "3 repositories/month",
            "10 MB maximum ZIP size",
            "1 repository history",
            "Limited Knowledge Graph/NLP and reports"
        ],
        caveats: [],
        requiresPayment: false
    },
    {
        id: "starter",
        name: "Starter",
        price: "$9.99",
        cadence: "/month",
        tagline: "For regular analysis of a few repositories.",
        includes: [
            "5 repositories/month",
            "Higher ZIP size limit than Free",
            "Full NLP, function analysis, reports and Coremation",
            "Groq free-tier setup guide and user API key support (once implemented)"
        ],
        caveats: [
            "Bring-your-own Groq key is not implemented yet — this plan lists it as a planned capability."
        ],
        requiresPayment: true
    },
    {
        id: "pro",
        name: "Pro",
        price: "$19.99",
        cadence: "/month",
        tagline: "For teams that want the whole product.",
        includes: [
            "Full product features",
            "User-provided Groq API key",
            "Maximum application-configured token limits, subject to provider limits"
        ],
        caveats: [
            "Provider rate limits still apply; no plan offers unlimited Groq usage."
        ],
        requiresPayment: true
    }
];

export function findPlan(id: string): Plan | undefined {
    return PLANS.find((plan) => plan.id === id);
}

/*
 * Plan selection is kept in localStorage until a real subscription backend
 * exists. A paid choice is stored as PENDING and must never be treated as an
 * active subscription.
 */
export const PLAN_STORAGE_KEY = "codeatlas.pendingPlan";

export interface PendingPlan {
    planId: PlanId;
    status: "pending";
    chosenAt: string;
}

export function readPendingPlan(): PendingPlan | null {
    if (typeof window === "undefined") {
        return null;
    }
    try {
        const raw = window.localStorage.getItem(PLAN_STORAGE_KEY);
        if (!raw) {
            return null;
        }
        const parsed = JSON.parse(raw) as Partial<PendingPlan>;
        if (parsed.status !== "pending" || !parsed.planId) {
            return null;
        }
        if (!findPlan(parsed.planId)) {
            return null;
        }
        return {
            planId: parsed.planId,
            status: "pending",
            chosenAt: parsed.chosenAt ?? new Date().toISOString()
        };
    } catch {
        return null;
    }
}

export function writePendingPlan(planId: PlanId): PendingPlan {
    const pending: PendingPlan = {
        planId,
        status: "pending",
        chosenAt: new Date().toISOString()
    };
    if (typeof window !== "undefined") {
        try {
            window.localStorage.setItem(
                PLAN_STORAGE_KEY,
                JSON.stringify(pending)
            );
        } catch {
            /* storage unavailable (private mode) — selection stays in memory */
        }
    }
    return pending;
}

export function clearPendingPlan(): void {
    if (typeof window !== "undefined") {
        try {
            window.localStorage.removeItem(PLAN_STORAGE_KEY);
        } catch {
            /* ignore */
        }
    }
}
