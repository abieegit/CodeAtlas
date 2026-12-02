const ENDPOINTS = [
    { method: "GET", path: "/api/health", note: "Neo4j connectivity" },
    { method: "POST", path: "/api/repositories/analyze", note: "upload a ZIP and queue it" },
    { method: "GET", path: "/api/jobs", note: "your analysis jobs" },
    { method: "GET", path: "/api/jobs/:id", note: "one job's stage and progress" },
    { method: "POST", path: "/api/jobs/:id/retry", note: "retry a failed job" },
    { method: "GET", path: "/api/repositories", note: "your repositories" },
    { method: "GET", path: "/api/graph", note: "the stored graph" },
    { method: "GET", path: "/api/analysis", note: "the scalability & sustainability report" },
    { method: "GET", path: "/api/workflows", note: "reconstructed workflows" },
    { method: "GET", path: "/api/journeys", note: "Coremation journeys" },
    { method: "GET", path: "/api/repositories/:id/source", note: "a source slice, ownership checked" }
];

export default function DocsPage() {

    return (
        <div className="mx-auto flex max-w-3xl flex-col gap-10 px-4 py-14 sm:px-6 sm:py-16">

            <header className="animate-fade-slide-up flex flex-col gap-4">
                <h1 className="bg-gradient-to-br from-white via-slate-100 to-indigo-200 bg-clip-text text-3xl font-semibold text-transparent sm:text-4xl">
                    Documentation
                </h1>
                <p className="text-base leading-relaxed text-slate-300">
                    How to use CodeAtlas, and how the analysis actually works.
                </p>
            </header>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">Quick start</h2>
                <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed text-neutral-300">
                    <li>
                        Create an account with your email. You start on the Free
                        plan.
                    </li>
                    <li>
                        Open the dashboard and choose a <code>.zip</code> archive
                        of a JavaScript or TypeScript project.
                    </li>
                    <li>
                        Upload it. The archive is queued and the worker analyses
                        it in the background; the progress panel shows each
                        stage as it completes.
                    </li>
                    <li>
                        When the job completes, the knowledge graph loads.
                        Switch to Analysis Report or Coremation from the header.
                    </li>
                </ol>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">What is analysed</h2>
                <p className="text-sm leading-relaxed text-neutral-300">
                    Only <code>.ts</code>, <code>.tsx</code>, <code>.js</code> and{" "}
                    <code>.jsx</code> files are read. Directories such as{" "}
                    <code>node_modules</code>, <code>dist</code> and{" "}
                    <code>.git</code> are skipped. Files that fail to parse are
                    logged and skipped, so one broken file never fails the whole
                    repository.
                </p>
                <p className="text-sm leading-relaxed text-neutral-300">
                    Node types are Repository, Directory, File, Class, Function
                    and Method. Relationships are CONTAINS, IMPORTS, CALLS and
                    EXTENDS. Each relationship records whether it was derived,
                    resolved or matched by name.
                </p>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">Limitations</h2>
                <ul className="flex list-disc flex-col gap-2 pl-5 text-sm leading-relaxed text-neutral-300">
                    <li>JavaScript and TypeScript only; ZIP input only.</li>
                    <li>
                        Analysis is static. CodeAtlas never runs the repository,
                        so a reconstructed journey is a candidate path, not a
                        captured trace.
                    </li>
                    <li>
                        Dynamic imports, re-exports and ambiguous overloads may be
                        left unresolved rather than guessed.
                    </li>
                    <li>
                        AI features depend on a configured model provider; when it
                        is unavailable, AI-only text falls back or reports the
                        error, and the deterministic analysis is unaffected.
                    </li>
                </ul>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">API reference</h2>
                <div className="glass-panel overflow-x-auto rounded-2xl">
                    <table className="w-full text-left text-sm">
                        <thead className="border-b border-indigo-400/15 text-xs uppercase tracking-wide text-indigo-300/80">
                            <tr>
                                <th className="px-4 py-3">Method</th>
                                <th className="px-4 py-3">Path</th>
                                <th className="px-4 py-3">Purpose</th>
                            </tr>
                        </thead>
                        <tbody>
                            {ENDPOINTS.map((endpoint) => (
                                <tr key={`${endpoint.method} ${endpoint.path}`} className="border-b border-white/5 last:border-0 hover:bg-white/[0.02]">
                                    <td className="px-4 py-3 font-medium text-indigo-300">{endpoint.method}</td>
                                    <td className="px-4 py-3 font-mono text-xs text-slate-100">{endpoint.path}</td>
                                    <td className="px-4 py-3 text-slate-300">{endpoint.note}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
                <p className="text-xs text-neutral-500">
                    All routes except <code>/api/health</code> require a bearer
                    token from Supabase Auth.
                </p>
            </section>

            <section className="flex flex-col gap-3">
                <h2 className="text-lg font-semibold text-white">Self-hosting</h2>
                <p className="text-sm leading-relaxed text-neutral-300">
                    The backend reads its configuration from environment
                    variables: the Neo4j connection, Supabase keys, Cloudflare R2
                    credentials and the optional model provider key. The API and
                    the worker are separate processes built from the same
                    backend, and the worker must run persistently.
                </p>
                <p className="text-xs text-neutral-500">
                    Variable names and setup steps are in the repository README
                    and the <code>backend/.env.example</code> template. Secrets
                    are never placed in frontend variables.
                </p>
            </section>
        </div>
    );
}
