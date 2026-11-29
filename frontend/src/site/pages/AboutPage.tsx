import { Link } from "../../router";

const STACK = [
    ["Frontend", "React 18, TypeScript, Vite, Tailwind CSS, D3"],
    ["API", "Node.js, Express 5, TypeScript"],
    ["Analysis", "Babel parser, TypeScript compiler API"],
    ["Graph", "Neo4j"],
    ["Data & auth", "Supabase (PostgreSQL + Auth)"],
    ["Storage", "Cloudflare R2 (private object storage)"],
    ["AI (optional)", "Groq, OpenAI-compatible chat completions"]
];

export default function AboutPage() {

    return (
        <div className="mx-auto flex max-w-3xl flex-col gap-12 px-4 py-16">

            <header className="flex flex-col gap-4">
                <h1 className="text-3xl font-semibold sm:text-4xl">About CodeAtlas</h1>
                <p className="text-base leading-relaxed text-neutral-400">
                    CodeAtlas is a final-year project. It asks a simple question:
                    when you open an unfamiliar repository, can static analysis
                    tell you how it fits together before you read a single file?
                </p>
            </header>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">Why a graph</h2>
                <p className="text-sm leading-relaxed text-neutral-300">
                    A file tree shows where code is stored. It does not show what
                    calls what, which module depends on which, or where a user
                    action enters the system. Modelling the repository as a graph
                    makes those relationships the primary thing you look at.
                </p>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">Built on</h2>
                <dl className="divide-y divide-neutral-900 rounded-lg border border-neutral-800">
                    {STACK.map(([label, value]) => (
                        <div
                            key={label}
                            className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
                        >
                            <dt className="text-xs uppercase tracking-wide text-neutral-500">
                                {label}
                            </dt>
                            <dd className="text-sm text-neutral-300 sm:text-right">
                                {value}
                            </dd>
                        </div>
                    ))}
                </dl>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">What is out of scope</h2>
                <p className="text-sm leading-relaxed text-neutral-300">
                    CodeAtlas does not run or trace your application, does not
                    generate code, and does not train models. Change-impact
                    analysis, runtime tracing and AI code generation are
                    deliberately excluded from this project.
                </p>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">Accounts &amp; plans</h2>
                <p className="text-sm leading-relaxed text-neutral-300">
                    Accounts and repository ownership are implemented. Plans are
                    defined and displayed, but payment is not enabled yet: a
                    paid plan selected today is recorded as pending rather than
                    activated.
                </p>
            </section>

            <div>
                <Link
                    to="/app"
                    className="rounded bg-white px-5 py-3 text-sm font-medium text-black"
                >
                    Get started
                </Link>
            </div>
        </div>
    );
}
