import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { analyzeArchive, listJobs, listRepositories, loadGraph } from "./api";
import AnalysisReportView from "./components/AnalysisReportView";
import DetailsPanel from "./components/DetailsPanel";
import FilterPanel from "./components/FilterPanel";
import GraphView, { type GraphViewHandle } from "./components/GraphView";
import Legend from "./components/Legend";
import SearchPanel from "./components/SearchPanel";
import UploadPanel from "./components/UploadPanel";
import JobStatusPanel from "./components/JobStatusPanel";
import FlowBoard from "./components/FlowBoard";
import ChangeImpactView from "./components/ChangeImpactView";
import BrandLogo from "./components/BrandLogo";
import {
    defaultFilters,
    filterGraph,
    FilterState
} from "./graphFilters";
import type { GraphData, GraphNode } from "./types";
import { useAuth } from "./auth/AuthContext";

type View = "graph" | "report" | "coremation" | "impact";

const VIEWS: Array<{ id: View; label: string }> = [
    { id: "graph", label: "Knowledge Graph" },
    { id: "report", label: "Analysis Report" },
    { id: "coremation", label: "Coremation" },
    { id: "impact", label: "Change Impact" }
];

export default function App() {

    const [graph, setGraph] = useState<GraphData | null>(null);
    const [selected, setSelected] = useState<GraphNode | null>(null);
    const [repository, setRepository] = useState("");
    const [repositoryId, setRepositoryId] = useState("");
    const [status, setStatus] = useState("");
    const [busy, setBusy] = useState(false);
    const [view, setView] = useState<View>("graph");
    const [filters, setFilters] = useState<FilterState>(defaultFilters);
    const [showIcons, setShowIcons] = useState(false);
    const [activeJobId, setActiveJobId] = useState("");
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const graphViewRef = useRef<GraphViewHandle | null>(null);

    const { user, signOut } = useAuth();

    /*
     * Build 06: the repository id is the stable handle every backend call
     * uses; the name is only for display. Falls back to the name when an
     * older response omits the id.
     */
    const repositoryKey = repositoryId || repository;

    const handleSelect = useCallback((node: GraphNode | null) => {
        setSelected(node);
    }, []);

    const handleSearchSelect = useCallback((node: GraphNode) => {
        setSelected(node);
        graphViewRef.current?.revealNode(node.id);
    }, []);

    const handleSearchReveal = useCallback(
        (nextFilters: FilterState, node: GraphNode) => {
            setFilters(nextFilters);
            setSelected(node);
            graphViewRef.current?.revealNode(node.id);
        },
        []
    );

    const handleAnalyze = useCallback(async (file: File) => {

        setBusy(true);
        setSelected(null);
        setStatus("Uploading repository...");

        try {

            const result = await analyzeArchive(file);

            setGraph(null);
            setRepository(result.repositoryName);
            setRepositoryId(result.repositoryId);
            setFilters(defaultFilters());
            setActiveJobId(result.jobId);
            setStatus(`Queued: ${result.repositoryName} — analysis started.`);

        } catch (error) {

            setStatus(`Error: ${(error as Error).message}`);

        } finally {

            setBusy(false);
        }

    }, []);

    /**
     * Build 07: when a job finishes, load its graph into the existing viewer.
     */
    const handleJobCompleted = useCallback(async (id: string) => {

        setStatus("Analysis complete — loading graph...");

        try {

            const stored = await loadGraph(id);

            setGraph(stored);
            setFilters(defaultFilters());
            setStatus(
                `Loaded ${stored.nodes.length} nodes, ` +
                    `${stored.relationships.length} relationships.`
            );

        } catch (error) {

            setStatus(`Error loading graph: ${(error as Error).message}`);

        } finally {

            setActiveJobId("");
        }

    }, []);

    /*
     * Build 07: on load, resume any active job from the backend so a refresh
     * (or a reopened app) keeps showing real progress instead of nothing.
     */
    useEffect(() => {

        let active = true;

        void (async () => {

            try {

                const jobs = await listJobs(5);

                const current = jobs.find(
                    (job) =>
                        job.status === "pending" || job.status === "processing"
                );

                if (!active || !current) {
                    return;
                }

                const repositories = await listRepositories().catch(
                    () => []
                );

                const match = repositories.find(
                    (entry) => entry.id === current.repositoryId
                );

                setRepositoryId(current.repositoryId);
                if (match) {
                    setRepository(match.name);
                }
                setActiveJobId(current.id);
                setStatus("Resuming analysis…");

            } catch {
                /* non-fatal: nothing to resume */
            }

        })();

        return () => {
            active = false;
        };

    }, []);

    const visibleGraph = useMemo(
        () => (graph ? filterGraph(graph, filters) : null),
        [graph, filters]
    );

    return (
        <div className="flex h-full flex-col text-slate-100">
            <header className="glass-nav z-30 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
                <div className="flex items-center gap-2.5">
                    <button
                        type="button"
                        aria-label="Toggle workspace sidebar"
                        aria-expanded={sidebarOpen}
                        onClick={() => setSidebarOpen((open) => !open)}
                        className="btn-liquid rounded-lg p-1.5 lg:hidden"
                    >
                        <svg
                            viewBox="0 0 24 24"
                            className="h-4 w-4 stroke-current"
                            fill="none"
                            strokeWidth="2"
                            strokeLinecap="round"
                        >
                            <path d="M4 7h16M4 12h16M4 17h16" />
                        </svg>
                    </button>

                    <div className="flex items-center gap-2">
                        <BrandLogo size={32} />
                        <h1 className="bg-gradient-to-r from-white via-slate-100 to-indigo-200 bg-clip-text text-base font-semibold text-transparent sm:text-lg">
                            CodeAtlas
                        </h1>
                    </div>

                    {repository && (
                        <span className="hidden rounded-full border border-indigo-400/25 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-200 md:inline-block">
                            {repository}
                        </span>
                    )}
                </div>

                <nav
                    aria-label="Workspace views"
                    className="order-3 flex w-full items-center justify-center gap-1 rounded-full border border-white/10 bg-white/[0.03] p-1 md:order-none md:w-auto"
                >
                    {VIEWS.map((entry) => {
                        const active = view === entry.id;
                        return (
                            <button
                                key={entry.id}
                                className={
                                    "flex-1 rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-200 md:flex-initial " +
                                    (active
                                        ? "bg-indigo-500/30 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] ring-1 ring-indigo-400/45"
                                        : "text-slate-400 hover:bg-white/[0.05] hover:text-white")
                                }
                                onClick={() => setView(entry.id)}
                            >
                                {entry.label}
                            </button>
                        );
                    })}
                </nav>

                <div className="flex items-center gap-2.5">
                    <div className="hidden xl:block">
                        <Legend />
                    </div>

                    {user?.email && (
                        <span className="hidden max-w-[14rem] truncate rounded-full border border-white/10 bg-white/[0.03] px-3 py-1 text-xs text-slate-300 sm:inline">
                            {user.email}
                        </span>
                    )}

                    <button
                        className="btn-liquid rounded-full px-3.5 py-1.5 text-xs font-medium"
                        onClick={() => void signOut()}
                    >
                        Sign out
                    </button>
                </div>
            </header>

            <div className="relative flex min-h-0 flex-1">
                {sidebarOpen && (
                    <div
                        className="animate-fade-in fixed inset-0 z-30 bg-black/65 backdrop-blur-sm lg:hidden"
                        onClick={() => setSidebarOpen(false)}
                    />
                )}

                <aside
                    className={
                        "glass-panel fixed inset-y-0 left-0 z-40 flex w-72 flex-col gap-4 overflow-y-auto border-r border-indigo-400/15 p-4 transition-transform duration-300 ease-out lg:static lg:z-auto lg:w-76 lg:translate-x-0 " +
                        (sidebarOpen ? "translate-x-0" : "-translate-x-full")
                    }
                >
                    <div className="flex items-center justify-between lg:hidden">
                        <span className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                            Workspace
                        </span>
                        <button
                            type="button"
                            aria-label="Close sidebar"
                            onClick={() => setSidebarOpen(false)}
                            className="btn-liquid rounded-lg px-2 py-1 text-xs"
                        >
                            &times;
                        </button>
                    </div>

                    <UploadPanel
                        busy={busy}
                        onAnalyze={handleAnalyze}
                    />

                    {activeJobId && (
                        <JobStatusPanel
                            jobId={activeJobId}
                            onCompleted={handleJobCompleted}
                        />
                    )}

                    {graph && view === "graph" && (
                        <div className="animate-fade-slide-up flex flex-col gap-4 border-t border-white/10 pt-4">
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    className="btn-liquid rounded-xl px-2.5 py-1.5 text-xs font-medium"
                                    onClick={() =>
                                        graphViewRef.current?.fitToView()
                                    }
                                >
                                    Fit graph
                                </button>

                                <button
                                    aria-pressed={showIcons}
                                    title="Experimental overlay: heuristic architectural icons"
                                    className={
                                        "rounded-xl px-2.5 py-1.5 text-xs font-medium " +
                                        (showIcons
                                            ? "btn-liquid-primary"
                                            : "btn-liquid")
                                    }
                                    onClick={() => setShowIcons((value) => !value)}
                                >
                                    Icons: {showIcons ? "On" : "Off"}
                                </button>
                            </div>

                            {showIcons && (
                                <p
                                    role="note"
                                    className="rounded-xl border border-red-500/30 bg-red-950/35 px-2.5 py-2 text-[10px] leading-snug text-red-300"
                                >
                                    Experimental: icons are heuristic guesses
                                    from names and paths — they may be wrong,
                                    and extra graphics can affect
                                    readability. Visualisation only: your ZIP
                                    and source files are never modified.
                                </p>
                            )}

                            <FilterPanel
                                filters={filters}
                                onChange={setFilters}
                                selectedId={selected?.id ?? null}
                            />
                        </div>
                    )}

                    {(repository || status) && (
                        <div className="mt-auto flex flex-col gap-1 border-t border-white/10 pt-3">
                            {repository && (
                                <p className="text-xs text-slate-400">
                                    Repository:{" "}
                                    <span className="font-medium text-slate-200">
                                        {repository}
                                    </span>
                                </p>
                            )}
                            {status && (
                                <p className="text-xs text-indigo-200/80">
                                    {status}
                                </p>
                            )}
                        </div>
                    )}
                </aside>

                <main className="relative flex min-h-0 flex-1 flex-col">
                    {graph && view === "graph" && (
                        <div className="w-full border-b border-indigo-400/15 bg-obsidian-950/60 p-2.5 backdrop-blur-md">
                            <SearchPanel
                                graph={graph}
                                filters={filters}
                                onSelectResult={handleSearchSelect}
                                onRevealResult={handleSearchReveal}
                            />
                        </div>
                    )}

                    <div className="relative min-h-0 flex-1">
                        {!graph ? (
                            <div className="flex h-full items-center justify-center p-6">
                                <div className="glass-card animate-fade-slide-up max-w-md rounded-2xl p-8 text-center">
                                    <div className="mx-auto mb-3 flex justify-center">
                                        <BrandLogo size={40} />
                                    </div>
                                    <p className="text-sm font-medium text-slate-200">
                                        Upload a repository ZIP to build its knowledge graph.
                                    </p>
                                    <p className="mt-1.5 text-xs text-slate-400">
                                        Use the sidebar to select a JavaScript or TypeScript archive.
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <>
                                {/*
                                 * The graph stays mounted when another tab is
                                 * shown so zoom, pan and node positions survive
                                 * tab switches.
                                 */}
                                <div
                                    className={
                                        "absolute inset-0 " +
                                        (view === "graph" ? "" : "hidden")
                                    }
                                >
                                    {visibleGraph &&
                                    visibleGraph.nodes.length > 0 ? (
                                        <GraphView
                                            ref={graphViewRef}
                                            graph={visibleGraph}
                                            selectedId={selected?.id ?? null}
                                            onSelect={handleSelect}
                                            layoutKey={repositoryKey || "all"}
                                            showIcons={showIcons}
                                        />
                                    ) : (
                                        <div className="flex h-full items-center justify-center text-sm text-slate-400">
                                            No nodes match the current filters.
                                        </div>
                                    )}
                                </div>

                                {view === "report" &&
                                    (repository !== "" ? (
                                        <AnalysisReportView
                                            repository={repositoryKey}
                                            repositoryName={repository}
                                        />
                                    ) : (
                                        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-slate-400">
                                            Analyze a repository first — the
                                            report is generated per stored
                                            repository.
                                        </div>
                                    ))}

                                {view === "coremation" &&
                                    (repository !== "" ? (
                                        <div className="absolute inset-0">
                                            <FlowBoard
                                                repositoryId={repositoryKey}
                                                repositoryName={repository}
                                                jobId={activeJobId}
                                            />
                                        </div>
                                    ) : (
                                        <div className="flex h-full items-center justify-center px-6 text-center text-sm text-slate-400">
                                            Analyze a repository first — workflows
                                            are reconstructed per stored repository.
                                        </div>
                                    ))}

                                {view === "impact" && graph && (
                                    <ChangeImpactView
                                        graph={graph}
                                        repositoryId={repositoryKey}
                                    />
                                )}
                            </>
                        )}
                    </div>
                </main>

                {graph && view === "graph" && (
                    <aside
                        className={
                            "glass-panel w-80 overflow-y-auto border-l border-indigo-400/15 p-4 " +
                            (selected
                                ? "fixed inset-y-0 right-0 z-30 animate-fade-in xl:static xl:z-auto"
                                : "hidden xl:block")
                        }
                    >
                        {selected && (
                            <div className="mb-2 flex justify-end xl:hidden">
                                <button
                                    type="button"
                                    aria-label="Close details"
                                    onClick={() => setSelected(null)}
                                    className="btn-liquid rounded-lg px-2 py-1 text-xs"
                                >
                                    Close
                                </button>
                            </div>
                        )}
                        <DetailsPanel
                            graph={visibleGraph}
                            node={selected}
                            onSelect={handleSelect}
                            repository={repositoryKey || undefined}
                        />
                    </aside>
                )}
            </div>
        </div>
    );
}
