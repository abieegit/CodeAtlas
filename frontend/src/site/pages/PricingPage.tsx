import { useAuth } from "../../auth/AuthContext";
import { Link, navigate } from "../../router";
import { PLANS } from "../plans";

/**
 * Build 9.1.2 — public pricing. The plan copy comes from `plans.ts`, the same
 * source the plan-selection screen reads, so the two cannot disagree.
 *
 * Payment is not implemented, so every paid plan is presented as "pending
 * payment" and no button claims to activate a subscription.
 */
export default function PricingPage() {

    const { session } = useAuth();

    function startFree(): void {
        if (session) {
            navigate("/app");
            return;
        }
        window.sessionStorage.setItem("codeatlas.afterLogin", "/app");
        navigate("/login");
    }

    return (
        <div className="mx-auto flex w-[80%] flex-col gap-10 px-4 py-14 sm:px-6 sm:py-16">

            <header className="animate-fade-slide-up flex flex-col gap-4">
                <h1 className="bg-gradient-to-br from-white via-slate-100 to-indigo-200 bg-clip-text text-3xl font-semibold text-transparent sm:text-4xl">
                    Pricing
                </h1>
                <p className="max-w-2xl text-base leading-relaxed text-black">
                    Start free. Payment is not enabled yet, so a paid plan stays pending.
                </p>
            </header>

            <div className="grid gap-5 lg:grid-cols-3">
                {PLANS.map((plan) => (
                    <article
                        key={plan.id}
                        className={
                            "glass-card flex flex-col rounded-2xl p-6 " +
                            (plan.id === "free"
                                ? "border-indigo-400/45 shadow-glass-indigo"
                                : "")
                        }
                    >
                        <div className="flex items-baseline justify-between">
                            <h2 className="text-lg font-semibold text-white">
                                {plan.name}
                            </h2>
                            {plan.id === "free" && (
                                <span className="rounded-full border border-indigo-400/35 bg-indigo-500/15 px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-indigo-200">
                                    Default
                                </span>
                            )}
                        </div>

                        <p className="mt-4 flex items-baseline gap-1">
                            <span className="text-3xl font-semibold text-white">
                                {plan.price}
                            </span>
                            <span className="text-sm text-slate-400">
                                {plan.cadence}
                            </span>
                        </p>

                        <p className="mt-2 text-sm text-slate-300">
                            {plan.tagline}
                        </p>

                        <ul className="mt-6 flex flex-1 flex-col gap-2 text-sm text-slate-200">
                            {plan.includes.map((item) => (
                                <li key={item} className="flex gap-2">
                                    <span aria-hidden="true" className="text-indigo-400">
                                        —
                                    </span>
                                    <span>{item}</span>
                                </li>
                            ))}
                        </ul>

                        {plan.caveats.length > 0 && (
                            <ul className="mt-4 flex flex-col gap-1 border-t border-white/10 pt-3 text-xs text-slate-400">
                                {plan.caveats.map((caveat) => (
                                    <li key={caveat}>{caveat}</li>
                                ))}
                            </ul>
                        )}

                        {plan.id === "free" ? (
                            <button
                                type="button"
                                onClick={startFree}
                                className="btn-liquid-primary mt-6 rounded-xl px-4 py-2.5 text-center text-sm font-medium"
                            >
                                Start free
                            </button>
                        ) : (
                            <Link
                                to="/choose-plan"
                                className="btn-liquid mt-6 rounded-xl px-4 py-2.5 text-center text-sm font-medium"
                            >
                                {`Choose ${plan.name}`}
                            </Link>
                        )}
                    </article>
                ))}
            </div>

            <p className="text-xs leading-relaxed text-slate-400">
                Limits are enforced by the application. No plan offers unlimited AI usage.
            </p>
        </div>
    );
}
