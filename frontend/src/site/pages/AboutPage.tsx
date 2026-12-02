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
        <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-14 sm:px-6 sm:py-16">

            <header className="animate-fade-slide-up flex flex-col gap-4">
                <h1 className="bg-gradient-to-br from-white via-slate-100 to-indigo-200 bg-clip-text text-3xl font-semibold text-transparent sm:text-4xl">
                    About CodeAtlas
                </h1>
                <p className="text-base leading-relaxed text-slate-300">
                    CodeAtlas is a final-year project. It asks a simple question:
                    when you open an unfamiliar repository, can static analysis
                    tell you how it fits together before you read a single file?
                </p>
            </header>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">Why a graph</h2>
                <p className="text-sm leading-relaxed text-slate-300">
                    A file tree shows where code is stored. It does not show what
                    calls what, which module depends on which, or where a user
                    action enters the system. Modelling the repository as a graph
                    makes those relationships the primary thing you look at.
                </p>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">Built on</h2>
                <dl className="glass-panel divide-y divide-white/10 rounded-2xl">
                    {STACK.map(([label, value]) => (
                        <div
                            key={label}
                            className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-6"
                        >
                            <dt className="text-xs font-medium uppercase tracking-wide text-indigo-300/80">
                                {label}
                            </dt>
                            <dd className="text-sm text-slate-200 sm:text-right">
                                {value}
                            </dd>
                        </div>
                    ))}
                </dl>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">What is out of scope</h2>
                <p className="text-sm leading-relaxed text-slate-300">
                    CodeAtlas does not run or trace your application, does not
                    generate code, and does not train models. Change-impact
                    analysis, runtime tracing and AI code generation are
                    deliberately excluded from this project.
                </p>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">Accounts &amp; plans</h2>
                <p className="text-sm leading-relaxed text-slate-300">
                    Accounts and repository ownership are implemented. Plans are
                    defined and displayed, but payment is not enabled yet: a
                    paid plan selected today is recorded as pending rather than
                    activated.
                </p>
            </section>

            <div>
                <Link
                    to="/app"
                    className="btn-liquid-primary rounded-full px-6 py-3 text-sm font-medium"
                >
                    Get started
                </Link>
            </div>
        </div>
    );
}
