import { Link } from "../../router";
import PipelineDiagram from "../PipelineDiagram";

interface Feature {
    title: string;
    summary: string;
    points: string[];
    status: string;
}

/*
 * Every feature below exists in the repository today. Nothing here describes
 * a capability that is not implemented.
 */
const FEATURES: Feature[] = [
    {
        title: "Knowledge graph",
        summary:
            "An interactive map of the repository: what contains what, which files import which, which functions call which, and which classes extend which.",
        points: [
            "Node types: Repository, Directory, File, Class, Function, Method",
            "Relationships: CONTAINS, IMPORTS, CALLS, EXTENDS",
            "Search, zoom, pan, drag and a details panel for every node",
            "Application and Full scope, plus reversible filters"
        ],
        status: "Implemented"
    },
    {
        title: "Analysis report",
        summary:
            "A scalability and sustainability assessment grounded in measured graph metrics rather than guesswork.",
        points: [
            "Two scores out of ten with a written verdict",
            "Strengths, risks, recommendations and stated limitations",
            "Cached per repository and graph signature",
            "Requires a configured AI key; the report is AI-generated"
        ],
        status: "Implemented"
    },
    {
        title: "Coremation",
        summary:
            "Business journeys reconstructed from static evidence — UI events, navigation, HTTP boundaries, database calls and state — then animated stage by stage.",
        points: [
            "Journeys grouped into user action, processing, backend, data, decision and outcome",
            "Every stage links back to its file and line range",
            "Branch-aware paths, with partial journeys labelled honestly",
            "Deterministic: it does not trace a running application"
        ],
        status: "Implemented"
    },
    {
        title: "Asynchronous analysis",
        summary:
            "Uploads are queued and processed by a separate worker, so the browser is never blocked on a long parse.",
        points: [
            "Private object storage for the uploaded archive",
            "A PostgreSQL job queue with atomic job claiming",
            "Live stage and progress reporting, resumable after a refresh",
            "Bounded retries, and a manual retry for failed jobs"
        ],
        status: "Implemented"
    },
    {
        title: "Accounts and ownership",
        summary:
            "Every repository belongs to the account that uploaded it, and access is enforced by the API.",
        points: [
            "Email signup, login, password reset and session restore",
            "Bearer-token verification on every protected route",
            "Ownership checked per request; foreign repositories are not disclosed",
            "Row level security on the database tables"
        ],
        status: "Implemented"
    },
    {
        title: "Bring your own Groq key",
        summary:
            "Attaching your own Groq API key is a planned capability of the Starter and Pro plans.",
        points: [
            "Not implemented yet — there is no settings screen or key storage",
            "AI features currently use a single server-side key",
            "No plan offers unlimited provider usage"
        ],
        status: "Planned"
    }
];

export default function FeaturesPage() {

    return (
        <div className="mx-auto flex max-w-6xl flex-col gap-12 px-4 py-16">

            <header className="flex flex-col gap-4">
                <h1 className="text-3xl font-semibold sm:text-4xl">
                    Everything CodeAtlas does today
                </h1>
                <p className="max-w-2xl text-base leading-relaxed text-neutral-400">
                    Each item below is marked with whether it is implemented in
                    the current build or planned. Nothing is listed as available
                    before it works.
                </p>
            </header>

            <PipelineDiagram />

            <div className="flex flex-col gap-4">
                {FEATURES.map((feature) => (
                    <article
                        key={feature.title}
                        className="rounded-lg border border-neutral-800 bg-neutral-950 p-6"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                            <h2 className="text-lg font-semibold text-white">
                                {feature.title}
                            </h2>
                            <span
                                className={
                                    "rounded border px-2 py-1 text-[11px] uppercase tracking-wide " +
                                    (feature.status === "Implemented"
                                        ? "border-neutral-700 text-neutral-300"
                                        : "border-neutral-800 text-neutral-500")
                                }
                            >
                                {feature.status}
                            </span>
                        </div>

                        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-neutral-400">
                            {feature.summary}
                        </p>

                        <ul className="mt-4 grid gap-2 text-sm text-neutral-300 sm:grid-cols-2">
                            {feature.points.map((point) => (
                                <li key={point} className="flex gap-2">
                                    <span aria-hidden="true" className="text-neutral-600">
                                        —
                                    </span>
                                    <span>{point}</span>
                                </li>
                            ))}
                        </ul>
                    </article>
                ))}
            </div>

            <div className="flex flex-wrap gap-3">
                <Link
                    to="/app"
                    className="rounded bg-white px-5 py-3 text-sm font-medium text-black"
                >
                    Get started
                </Link>
                <Link
                    to="/pricing"
                    className="rounded border border-neutral-800 px-5 py-3 text-sm text-neutral-300 hover:border-white hover:text-white"
                >
                    View pricing
                </Link>
            </div>
        </div>
    );
}
