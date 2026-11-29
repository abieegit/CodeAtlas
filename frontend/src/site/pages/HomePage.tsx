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
        <div className="mx-auto flex max-w-6xl flex-col gap-16 px-4 py-16">

            <section className="flex flex-col gap-6">
                <p className="text-xs uppercase tracking-[0.2em] text-neutral-500">
                    Static analysis for JavaScript &amp; TypeScript
                </p>

                <h1 className="max-w-3xl text-4xl font-semibold leading-tight sm:text-5xl">
                    Understand an unfamiliar codebase as a graph, not a file tree.
                </h1>

                <p className="max-w-2xl text-base leading-relaxed text-neutral-400">
                    Upload a ZIP. CodeAtlas parses every file, extracts the
                    entities and relationships, and gives you an interactive
                    graph of how the code actually connects — plus a report and
                    a walkthrough of the journeys it can prove from source.
                </p>

                <div className="flex flex-wrap items-center gap-3">
                    <Link
                        to="/app"
                        className="rounded bg-white px-5 py-3 text-sm font-medium text-black"
                    >
                        Get started
                    </Link>
                    <Link
                        to="/features"
                        className="rounded border border-neutral-800 px-5 py-3 text-sm text-neutral-300 hover:border-white hover:text-white"
                    >
                        See what it does
                    </Link>
                </div>

                <p className="text-xs text-neutral-600">
                    Analysis is static: CodeAtlas reads source, it never runs
                    your code.
                </p>
            </section>

            <section className="flex flex-col gap-4">
                <h2 className="text-sm font-medium uppercase tracking-wider text-neutral-500">
                    How it works
                </h2>
                <PipelineDiagram />
            </section>

            <section className="flex flex-col gap-6">
                <h2 className="text-2xl font-semibold">What you get</h2>
                <div className="grid gap-4 sm:grid-cols-2">
                    {CAPABILITIES.map((item) => (
                        <article
                            key={item.title}
                            className="rounded-lg border border-neutral-800 bg-neutral-950 p-5"
                        >
                            <h3 className="text-sm font-semibold text-white">
                                {item.title}
                            </h3>
                            <p className="mt-2 text-sm leading-relaxed text-neutral-400">
                                {item.body}
                            </p>
                        </article>
                    ))}
                </div>
            </section>

            <section className="flex flex-col items-start gap-4 rounded-lg border border-neutral-800 p-8">
                <h2 className="text-xl font-semibold">
                    Start with the Free plan
                </h2>
                <p className="max-w-xl text-sm leading-relaxed text-neutral-400">
                    Free includes 3 repositories a month and a 10 MB ZIP limit.
                    Paid plans are listed on the pricing page; payment is not
                    enabled yet, so a paid selection stays pending.
                </p>
                <Link
                    to="/pricing"
                    className="rounded border border-neutral-800 px-4 py-2 text-sm text-neutral-300 hover:border-white hover:text-white"
                >
                    Compare plans
                </Link>
            </section>
        </div>
    );
}
