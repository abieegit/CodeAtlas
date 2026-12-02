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
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-12 sm:px-6">

            <header className="animate-fade-slide-up flex flex-col gap-3">
                <h1 className="bg-gradient-to-br from-white via-slate-100 to-indigo-200 bg-clip-text text-2xl font-semibold text-transparent sm:text-3xl">
                    Choose your plan
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                    {user?.email ? `Signed in as ${user.email}. ` : ""}
                    Your account is on the Free plan. Paid plans are recorded as
                    pending until payment is available.
                </p>
            </header>

            {pending && (
                <div
                    role="status"
                    className="rounded-xl border border-amber-500/35 bg-amber-950/35 px-4 py-3 text-sm text-amber-300 backdrop-blur-md"
                >
                    <strong className="font-medium">
                        {pending.planId === "starter" ? "Starter" : "Pro"} selected — pending payment.
                    </strong>{" "}
                    No subscription has been activated and no charge has been
                    made. Payment is not enabled yet, so you will stay on the
                    Free plan for now.
                </div>
            )}

            <div className="grid gap-5 lg:grid-cols-3">
                {PLANS.map((plan) => {

                    const isPending = pending?.planId === plan.id;

                    return (
                        <article
                            key={plan.id}
                            className={
                                "glass-card flex flex-col rounded-2xl p-6 " +
                                (plan.id === "free"
                                    ? "border-indigo-400/45 shadow-glass-indigo"
                                    : isPending
                                      ? "border-amber-500/45"
                                      : "")
                            }
                        >
                            <div className="flex items-baseline justify-between">
                                <h2 className="text-lg font-semibold text-white">
                                    {plan.name}
                                </h2>
                                {plan.id === "free" ? (
                                    <span className="rounded-full border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-indigo-200">
                                        Current
                                    </span>
                                ) : isPending ? (
                                    <span className="rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] uppercase tracking-wide text-amber-300">
                                        Pending
                                    </span>
                                ) : null}
                            </div>

                            <p className="mt-3 flex items-baseline gap-1">
                                <span className="text-2xl font-semibold text-white">
                                    {plan.price}
                                </span>
                                <span className="text-sm text-slate-400">
                                    {plan.cadence}
                                </span>
                            </p>

                            <ul className="mt-4 flex flex-1 flex-col gap-2 text-sm text-slate-200">
                                {plan.includes.map((item) => (
                                    <li key={item} className="flex gap-2">
                                        <span aria-hidden="true" className="text-indigo-400">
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
                                        "mt-6 rounded-xl px-4 py-2.5 text-sm font-medium " +
                                        (isPending
                                            ? "btn-liquid border-amber-500/40 text-amber-300"
                                            : "btn-liquid")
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
                                    className="btn-liquid-primary mt-6 rounded-xl px-4 py-2.5 text-sm font-medium"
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
                    className="btn-liquid rounded-full px-5 py-2 text-sm font-medium"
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
