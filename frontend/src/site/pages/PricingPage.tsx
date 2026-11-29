import { Link } from "../../router";
import { PLANS } from "../plans";

/**
 * Build 9.1.2 — public pricing. The plan copy comes from `plans.ts`, the same
 * source the plan-selection screen reads, so the two cannot disagree.
 *
 * Payment is not implemented, so every paid plan is presented as "pending
 * payment" and no button claims to activate a subscription.
 */
export default function PricingPage() {

    return (
        <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-16">

            <header className="flex flex-col gap-4">
                <h1 className="text-3xl font-semibold sm:text-4xl">Pricing</h1>
                <p className="max-w-2xl text-base leading-relaxed text-neutral-400">
                    Start free. Paid plans are listed with their limits, but
                    payment is not enabled yet — selecting a paid plan records
                    it as pending and does not activate a subscription.
                </p>
            </header>

            <div className="grid gap-4 lg:grid-cols-3">
                {PLANS.map((plan) => (
                    <article
                        key={plan.id}
                        className={
                            "flex flex-col rounded-lg border p-6 " +
                            (plan.id === "free"
                                ? "border-white bg-neutral-950"
                                : "border-neutral-800 bg-neutral-950")
                        }
                    >
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-lg font-semibold text-white">
                                {plan.name}
                            </h2>
                            {plan.id === "free" && (
                                <span className="text-[11px] uppercase tracking-wide text-neutral-400">
                                    Default
                                </span>
                            )}
                        </div>

                        <p className="mt-4 flex items-baseline gap-1">
                            <span className="text-3xl font-semibold text-white">
                                {plan.price}
                            </span>
                            <span className="text-sm text-neutral-500">
                                {plan.cadence}
                            </span>
                        </p>

                        <p className="mt-2 text-sm text-neutral-400">
                            {plan.tagline}
                        </p>

                        <ul className="mt-6 flex flex-1 flex-col gap-2 text-sm text-neutral-300">
                            {plan.includes.map((item) => (
                                <li key={item} className="flex gap-2">
                                    <span aria-hidden="true" className="text-neutral-600">
                                        —
                                    </span>
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>

                        {plan.caveats.length > 0 && (
                            <ul className="mt-4 flex flex-col gap-1 border-t border-neutral-800 pt-3 text-xs text-neutral-500">
                                {plan.caveats.map((caveat) => (
                                    <li key={caveat}>{caveat}</li>
                                ))}
                            </ul>
                        )}

                        <Link
                            to="/choose-plan"
                            className={
                                "mt-6 rounded px-4 py-2 text-center text-sm font-medium " +
                                (plan.id === "free"
                                    ? "bg-white text-black"
                                    : "border border-neutral-800 text-neutral-300 hover:border-white hover:text-white")
                            }
                        >
                            {plan.requiresPayment
                                ? `Choose ${plan.name}`
                                : "Start free"}
                        </Link>
                    </article>
                ))}
            </div>

            <p className="text-xs leading-relaxed text-neutral-500">
                Limits are enforced by the application, not just displayed here.
                Provider rate limits for any AI key still apply, and no plan
                offers unlimited AI usage.
            </p>
        </div>
    );
}
