import { Link } from "../../router";
import PipelineDiagram from "../PipelineDiagram";

const CAPABILITIES = [
    {
        title: "Interactive knowledge graph",
        body: "Files, classes, functions and methods are parsed from the AST and drawn as a force-directed graph you can zoom, pan and search."
    },
    {
        title: "Scalability & sustainability report",
        body: "Measured graph metrics feed a structured report: two scores, strengths, risks and prioritised recommendations."
    },
    {
        title: "Coremation business journeys",
        body: "Candidate user journeys are reconstructed from static evidence and animated stage by stage, with the source behind every step."
    },
    {
        title: "Repositories you own",
        body: "Every upload belongs to your account. Graphs are stored per repository and served behind an ownership check."
    }
];

export default function HomePage() {

    return (
        <div className="mx-auto flex max-w-6xl flex-col gap-16 px-4 py-14 sm:px-6 sm:py-20">

            <section className="animate-fade-slide-up flex flex-col gap-6">
                <span className="inline-flex w-fit items-center gap-2 rounded-full border border-indigo-400/25 bg-indigo-500/10 px-3.5 py-1 text-xs font-medium uppercase tracking-[0.16em] text-indigo-300 backdrop-blur-md">
                    <span className="h-1.5 w-1.5 rounded-full bg-indigo-400 shadow-[0_0_8px_#818cf8]" />
                    Static analysis for JavaScript &amp; TypeScript
                </span>

                <h1 className="max-w-3xl bg-gradient-to-br from-white via-slate-100 to-indigo-200 bg-clip-text text-4xl font-semibold leading-tight text-transparent sm:text-5xl">
                    Understand an unfamiliar codebase as a graph, not a file tree.
                </h1>

                <p className="max-w-2xl text-base leading-relaxed text-slate-300">
                    Upload a ZIP. CodeAtlas parses every file, extracts the
                    entities and relationships, and gives you an interactive
                    graph of how the code actually connects — plus a report and
                    a walkthrough of the journeys it can prove from source.
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                    <Link
                        to="/app"
                        className="btn-liquid-primary rounded-full px-6 py-3 text-sm font-medium"
                    >
                        Get started
                    </Link>
                    <Link
                        to="/features"
                        className="btn-liquid rounded-full px-6 py-3 text-sm font-medium"
                    >
                        See what it does
                    </Link>
                </div>

                <p className="text-xs text-slate-400">
                    Analysis is static: CodeAtlas reads source, it never runs
                    your code.
                </p>
            </section>

            <section className="animate-fade-slide-up flex flex-col gap-4 [animation-delay:80ms]">
                <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-300/80">
                    How it works
                </h2>
                <PipelineDiagram />
            </section>

            <section className="animate-fade-slide-up flex flex-col gap-6 [animation-delay:140ms]">
                <h2 className="text-2xl font-semibold text-white">What you get</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                    {CAPABILITIES.map((item) => (
                        <article
                            key={item.title}
                            className="glass-card rounded-2xl p-6 hover:-translate-y-0.5"
                        >
                            <h3 className="text-sm font-semibold text-white">
                                {item.title}
                            </h3>
                            <p className="mt-2 text-sm leading-relaxed text-slate-300">
                                {item.body}
                            </p>
                        </article>
                    ))}
                </div>
            </section>

            <section className="glass-panel animate-fade-slide-up flex flex-col items-start gap-4 rounded-2xl p-8 [animation-delay:200ms] sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-2">
                    <h2 className="text-xl font-semibold text-white">
                        Start with the Free plan
                    </h2>
                    <p className="max-w-xl text-sm leading-relaxed text-slate-300">
                        Free includes 3 repositories a month and a 10 MB ZIP limit.
                        Paid plans are listed on the pricing page; payment is not
                        enabled yet, so a paid selection stays pending.
                    </p>
                </div>
                <Link
                    to="/pricing"
                    className="btn-liquid shrink-0 rounded-full px-5 py-2.5 text-sm font-medium"
                >
                    Compare plans
                </Link>
            </section>
        </div>
    );
}
