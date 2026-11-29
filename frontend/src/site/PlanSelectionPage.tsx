import { useState } from "react";

import { useAuth } from "../auth/AuthContext";
import { Link, navigate } from "../router";
import {
    clearPendingPlan,
    PLANS,
    readPendingPlan,
    writePendingPlan,
    type PlanId,
    type PendingPlan
} from "./plans";

/**
 * Build 9.1.2 — plan selection.
 *
 * New accounts start on Free. A paid plan can only be recorded as PENDING:
 * there is no payment provider and no subscription backend yet, so nothing
 * here activates a paid subscription. That is deliberate — a paid plan must
 * never be marked active without verified payment.
 *
 * The choice is stored locally so the flow survives a refresh; the backend
 * remains the authority and currently knows nothing about plans.
 */
export default function PlanSelectionPage() {

    const { user } = useAuth();

    const [pending, setPending] = useState<PendingPlan | null>(() =>
        readPendingPlan()
    );

    function choose(planId: PlanId) {

        if (planId === "free") {
            clearPendingPlan();
            setPending(null);
            navigate("/app");
            return;
        }

        setPending(writePendingPlan(planId));
    }

    return (
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-12">

            <header className="flex flex-col gap-3">
                <h1 className="text-2xl font-semibold sm:text-3xl">
                    Choose your plan
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-neutral-400">
                    {user?.email ? `Signed in as ${user.email}. ` : ""}
                    Your account is on the Free plan. Paid plans are recorded as
                    pending until payment is available.
                </p>
            </header>

            {pending && (
                <div
                    role="status"
                    className="rounded border border-amber-900/60 bg-amber-950/30 px-4 py-3 text-sm text-amber-400"
                >
                    <strong className="font-medium">
                        {pending.planId === "starter" ? "Starter" : "Pro"} selected — pending payment.
                    </strong>{" "}
                    No subscription has been activated and no charge has been
                    made. Payment is not enabled yet, so you will stay on the
                    Free plan for now.
                </div>
            )}

            <div className="grid gap-4 lg:grid-cols-3">
                {PLANS.map((plan) => {

                    const isPending = pending?.planId === plan.id;

                    return (
                        <article
                            key={plan.id}
                            className={
                                "flex flex-col rounded-lg border p-6 " +
                                (plan.id === "free"
                                    ? "border-white bg-neutral-950"
                                    : isPending
                                      ? "border-amber-900/60 bg-neutral-950"
                                      : "border-neutral-800 bg-neutral-950")
                            }
                        >
                            <div className="flex items-baseline justify-between">
                                <h2 className="text-lg font-semibold text-white">
                                    {plan.name}
                                </h2>
                                {plan.id === "free" ? (
                                    <span className="rounded border border-neutral-700 px-2 py-0.5 text-[11px] uppercase tracking-wide text-neutral-300">
                                        Current
                                    </span>
                                ) : isPending ? (
                                    <span className="rounded border border-amber-900/60 px-2 py-0.5 text-[11px] uppercase tracking-wide text-amber-400">
                                        Pending
                                    </span>
                                ) : null}
                            </div>

                            <p className="mt-3 flex items-baseline gap-1">
                                <span className="text-2xl font-semibold text-white">
                                    {plan.price}
                                </span>
                                <span className="text-sm text-neutral-500">
                                    {plan.cadence}
                                </span>
                            </p>

                            <ul className="mt-4 flex flex-1 flex-col gap-2 text-sm text-neutral-300">
                                {plan.includes.map((item) => (
                                    <li key={item} className="flex gap-2">
                                        <span aria-hidden="true" className="text-neutral-600">
                                            —
                                        </span>
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ul>

                            {plan.requiresPayment ? (
                                <button
                                    type="button"
                                    onClick={() => choose(plan.id)}
                                    className={
                                        "mt-6 rounded border px-4 py-2 text-sm font-medium " +
                                        (isPending
                                            ? "border-amber-900/60 text-amber-400"
                                            : "border-neutral-800 text-neutral-300 hover:border-white hover:text-white")
                                    }
                                >
                                    {isPending
                                        ? "Selected (pending payment)"
                                        : `Select ${plan.name}`}
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => choose("free")}
                                    className="mt-6 rounded bg-white px-4 py-2 text-sm font-medium text-black"
                                >
                                    Continue with Free
                                </button>
                            )}
                        </article>
                    );
                })}
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <Link
                    to="/app"
                    className="rounded border border-neutral-800 px-4 py-2 text-sm text-neutral-300 hover:border-white hover:text-white"
                >
                    Skip for now
                </Link>
                <p className="text-xs text-neutral-500">
                    You can change this later; no payment details are collected
                    on this page.
                </p>
            </div>
        </div>
    );
}
