import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
    Background,
    MarkerType,
    NodeToolbar,
    Position,
    ReactFlow,
    ReactFlowProvider,
    useReactFlow,
    type Edge,
    type Node
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import {
    fetchEntityRelations,
    fetchFlow,
    fetchJob,
    fetchRepositorySummary,
    fetchSource,
    listFlows,
    listJobs,
    retryJob,
    type AnalysisJob,
    type FlowListItem
} from "../api";
import {
    LANES,
    labelBetween,
    laneIndex,
    moveIndex,
    visibleItems,
    type BoardGap,
    type BoardGroup,
    type BoardStep
} from "../flowBoard";

const STAGES = [
    "uploading",
    "queued",
    "downloading",
    "extracting",
    "parsing",
    "building_graph",
    "tracing_flows",
    "completed"
];

const LANE_MARK: Record<string, string> = {
    page: "P",
    route: "R",
    service: "S",
    data: "D",
    external: "N"
};

interface FlowDetail {
    id: string;
    title: string;
    steps: BoardStep[];
    edges: Array<{ id: string; from: string; to: string; label: string }>;
    gaps: BoardGap[];
    groups: BoardGroup[];
}

interface Props {
    repositoryId: string;
    repositoryName: string;
    jobId?: string;
}

function seconds(start: string, end: string): string {
    const value = Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000));
    return `${value}s`;
}

function StepNode({ data }: { data: {
    label: string;
    gap: boolean;
    active: boolean;
    done: boolean;
    file?: string;
    symbol?: string;
    open: boolean;
    selected?: boolean;
    card?: ReactNode;
} }) {
    return (
        <div
            className={
                "w-52 rounded-2xl border px-3 py-2 text-left text-[13px] shadow-glass " +
                (data.gap
                    ? "border-dashed border-amber-700 bg-amber-100 text-amber-800"
                    : "border-slate-200 bg-white text-ink") +
                (data.active ? " ring-2 ring-teal-800" : "") +
                (data.done ? " opacity-45" : "")
            }
        >
            <div className="font-semibold">{data.label}</div>
            {data.open && data.file && (
                <div className="mt-1 text-muted">{data.file}</div>
            )}
            {data.open && data.symbol && (
                <div className="text-muted">{data.symbol}</div>
            )}
            {data.selected && data.card && (
                <NodeToolbar isVisible position={Position.Right}>
                    {data.card}
                </NodeToolbar>
            )}
        </div>
    );
}

const nodeTypes = { step: StepNode };

function Canvas({
    nodes,
    edges,
    activeId,
    playing,
    onNodeClick
}: {
    nodes: Node[];
    edges: Edge[];
    activeId: string;
    playing: boolean;
    onNodeClick: (id: string) => void;
}) {
    const flow = useReactFlow();
    useEffect(() => {
        if (!playing || !activeId) {
            return;
        }
        const node = nodes.find((item) => item.id === activeId);
        if (node) {
            flow.setCenter(node.position.x + 100, node.position.y + 30, { duration: 200 });
        }
    }, [activeId, playing, nodes, flow]);
    return (
        <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            nodesDraggable={false}
            onNodeClick={(_, node) => onNodeClick(node.id)}
            onPaneClick={() => onNodeClick("")}
        >
            <Background />
        </ReactFlow>
    );
}

export default function FlowBoard({
    repositoryId,
    repositoryName,
    jobId
}: Props) {
    const [flows, setFlows] = useState<FlowListItem[] | null>(null);
    const [error, setError] = useState("");
    const [query, setQuery] = useState("");
    const [othersOpen, setOthersOpen] = useState(false);
    const [drawer, setDrawer] = useState(false);
    const [summary, setSummary] = useState<Awaited<ReturnType<typeof fetchRepositorySummary>>["summary"] | undefined>(undefined);
    const [job, setJob] = useState<AnalysisJob | null>(null);
    const [timelineOpen, setTimelineOpen] = useState(true);
    const [now, setNow] = useState(Date.now());
    const [detail, setDetail] = useState<FlowDetail | null>(null);
    const [detailError, setDetailError] = useState("");
    const [expanded, setExpanded] = useState<Set<string>>(new Set());
    const [shown, setShown] = useState<Set<string>>(new Set());
    const [index, setIndex] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [speed, setSpeed] = useState(1);
    const [selected, setSelected] = useState<string>("");
    const [relations, setRelations] = useState<{ uses: Array<{ id: string; symbol: string }>; usedBy: Array<{ id: string; symbol: string }> } | null>(null);
    const [code, setCode] = useState<string[] | null>(null);
    const [focus, setFocus] = useState("");
    const reduceMotion = typeof window.matchMedia === "function"
        && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    useEffect(() => {
        let active = true;
        setFlows(null);
        setSummary(undefined);
        setError("");
        void listFlows(repositoryId)
            .then((body) => {
                if (!active) {
                    return;
                }
                setFlows(body.flows);
                if (!body.flows.some((flow) => flow.group === "Main flows")) {
                    setOthersOpen(true);
                }
            })
            .catch((cause: Error) => {
                if (active) {
                    setError(cause.message);
                    setFlows([]);
                }
            });
        void fetchRepositorySummary(repositoryId)
            .then((body) => active && setSummary(body.summary))
            .catch(() => active && setSummary(null));
        return () => {
            active = false;
        };
    }, [repositoryId]);

    useEffect(() => {
        let active = true;
        let timer = 0;
        async function tick() {
            try {
                const current = jobId
                    ? await fetchJob(jobId)
                    : (await listJobs()).find((item) => item.repositoryId === repositoryId) ?? null;
                if (!active) {
                    return;
                }
                setJob(current);
                if (current && (current.status === "pending" || current.status === "processing")) {
                    timer = window.setTimeout(tick, 1000);
                }
            } catch {
                if (active) {
                    timer = window.setTimeout(tick, 1000);
                }
            }
        }
        void tick();
        return () => {
            active = false;
            window.clearTimeout(timer);
        };
    }, [jobId, repositoryId]);

    useEffect(() => {
        const timer = window.setInterval(() => setNow(Date.now()), 1000);
        return () => window.clearInterval(timer);
    }, []);

    const items = useMemo(
        () => detail ? visibleItems(detail.steps, detail.groups, detail.gaps, expanded) : [],
        [detail, expanded]
    );

    useEffect(() => {
        if (!playing) {
            return;
        }
        const timer = window.setInterval(() => {
            setIndex((value) => moveIndex(value, items.length, 1));
        }, 900 / speed);
        return () => window.clearInterval(timer);
    }, [playing, speed, items.length]);

    const load = useCallback(async (id: string) => {
        setDetailError("");
        setDetail(null);
        setSelected("");
        setIndex(0);
        setPlaying(false);
        setDrawer(false);
        try {
            setDetail(await fetchFlow(repositoryId, id) as unknown as FlowDetail);
        } catch (cause) {
            setDetailError((cause as Error).message);
        }
    }, [repositoryId]);

    useEffect(() => {
        function onKey(event: KeyboardEvent) {
            if (event.key === "Escape") {
                setSelected("");
            }
            if (event.key === " " && detail) {
                event.preventDefault();
                setPlaying((value) => !value);
            }
            if (event.key === "ArrowRight") {
                setIndex((value) => moveIndex(value, items.length, 1));
            }
            if (event.key === "ArrowLeft") {
                setIndex((value) => moveIndex(value, items.length, -1));
            }
        }
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [detail, items.length]);

    async function openNode(id: string) {
        setSelected(id);
        setCode(null);
        setFocus("");
        const step = detail?.steps.find((item) => item.id === id);
        if (!step?.entityId) {
            setRelations(null);
            return;
        }
        try {
            const body = await fetchEntityRelations(repositoryId, step.entityId);
            setRelations(body);
        } catch {
            setRelations({ uses: [], usedBy: [] });
        }
    }

    const selectedStep = detail?.steps.find((item) => item.id === selected);
    function focusRelation(id: string, symbol: string) {
        const match = detail?.steps.find((step) => step.entityId === id);
        if (match) {
            void openNode(match.id);
        } else {
            setFocus(symbol || id);
        }
    }
    const card = selectedStep ? (
        <div className="w-72 rounded-2xl border border-slate-200 bg-white p-3 text-sm shadow-glass">
            <p className="font-semibold">{selectedStep.label}</p>
            <p className="text-[13px] text-muted">{selectedStep.evidence.file}:{selectedStep.evidence.startLine}-{selectedStep.evidence.endLine}</p>
            <p className="mt-1 text-[13px]">{selectedStep.origin === "static" ? "Verified in code" : "Pattern match"}</p>
            <button
                type="button"
                className="mt-2 underline"
                onClick={() => void fetchSource(
                    repositoryId,
                    selectedStep.evidence.file,
                    selectedStep.evidence.startLine,
                    selectedStep.evidence.endLine
                ).then((slice) => setCode(slice.lines)).catch(() => setCode(["Could not load the source."]))}
            >
                View code
            </button>
            {code && (
                <pre className="mt-2 max-h-40 overflow-auto rounded-xl bg-amber-100 p-2 text-[13px]">
                    {code.map((line, lineIndex) => <div key={lineIndex}>{line}</div>)}
                </pre>
            )}
            <p className="mt-2 font-semibold">Uses</p>
            {(relations?.uses ?? []).map((item) => (
                <button key={item.id} type="button" className="block text-left text-[13px] text-primary" onClick={() => focusRelation(item.id, item.symbol)}>{item.symbol || item.id}</button>
            ))}
            <p className="mt-2 font-semibold">Used by</p>
            {(relations?.usedBy ?? []).map((item) => (
                <button key={item.id} type="button" className="block text-left text-[13px] text-primary" onClick={() => focusRelation(item.id, item.symbol)}>{item.symbol || item.id}</button>
            ))}
            {focus && <p className="mt-2 text-[13px]">Focus: {focus}</p>}
            <button type="button" className="mt-2 text-[13px]" onClick={() => setSelected("")}>Close</button>
        </div>
    ) : null;

    const nodes: Node[] = [];
    const edges: Edge[] = [];
    if (detail) {
        const rows = new Map<number, number>();
        for (const lane of LANES) {
            nodes.push({
                id: `lane:${lane.id}`,
                position: { x: laneIndex(lane.id) * 260, y: 0 },
                data: { label: lane.title, gap: false, active: false, done: false, open: false },
                type: "step",
                draggable: false,
                selectable: false
            });
        }
        items.forEach((item, itemIndex) => {
            const column = laneIndex(item.lane);
            const row = (rows.get(column) ?? 0) + 1;
            rows.set(column, row);
            nodes.push({
                id: item.id,
                position: { x: column * 260, y: row * 110 },
                data: {
                    label: item.label,
                    gap: item.gap,
                    active: itemIndex === index && playing,
                    done: playing && itemIndex < index,
                    file: shown.has(item.id) ? item.step?.evidence.file : undefined,
                    symbol: shown.has(item.id) ? item.step?.evidence.symbol : undefined,
                    open: shown.has(item.id),
                    selected: item.id === selected,
                    card: item.id === selected ? card : undefined
                },
                type: "step"
            });
            if (itemIndex > 0) {
                edges.push({
                    id: `e-${item.id}`,
                    source: items[itemIndex - 1].id,
                    target: item.id,
                    label: labelBetween(items[itemIndex - 1], item, detail.edges, detail.groups),
                    animated: !reduceMotion,
                    markerEnd: { type: MarkerType.ArrowClosed }
                });
            }
        });
    }

    const filtered = (flows ?? []).filter((flow) =>
        `${flow.title} ${flow.summary}`.toLowerCase().includes(query.toLowerCase())
    );
    const main = filtered.filter((flow) => flow.group === "Main flows");
    const other = filtered.filter((flow) => flow.group !== "Main flows");
    const activeStage = job?.stage ?? "";
    const running = job?.status === "pending" || job?.status === "processing";

    function field(value: string | number | undefined) {
        if (value === undefined || (running && summary === undefined)) {
            return <span className="inline-block h-4 w-16 animate-pulse rounded bg-slate-200" />;
        }
        return value;
    }

    return (
        <section className="flex h-full flex-col gap-3 overflow-hidden bg-white/90 p-3">
            <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-glass">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <h2 className="text-lg font-semibold">{repositoryName || "Repository"}</h2>
                        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[13px] text-muted sm:grid-cols-3">
                            <div>Files {field(summary?.fileCount)}</div>
                            <div>Nodes {field(summary?.nodeCount)}</div>
                            <div>Relationships {field(summary?.relationshipCount)}</div>
                            <div>Flows {field(summary?.flowCount)}</div>
                            <div>Analysed {field(summary?.analysedAt ? new Date(summary.analysedAt).toLocaleString() : undefined)}</div>
                        </dl>
                    </div>
                </div>
                {(running || timelineOpen) && (
                    <div className="mt-3">
                        <button type="button" className="text-[13px] text-primary" onClick={() => setTimelineOpen((value) => !value)}>
                            {timelineOpen ? "Hide extraction" : "Show extraction"}
                        </button>
                        {timelineOpen && (
                            <ol className="mt-2 flex gap-2 overflow-x-auto text-[13px]">
                                {STAGES.map((stage) => {
                                    const entry = job?.stageLog?.find((item) => item.stage === stage);
                                    const done = Boolean(entry) && stage !== activeStage;
                                    const active = stage === activeStage && running;
                                    return (
                                        <li key={stage} className={active ? "animate-pulse text-primary" : done ? "text-ink" : "text-muted"}>
                                            {done ? "✓ " : ""}{stage.replace(/_/g, " ")}
                                            {entry && <span> {seconds(entry.startedAt, active ? new Date(now).toISOString() : entry.endedAt)}</span>}
                                        </li>
                                    );
                                })}
                            </ol>
                        )}
                        {job?.stageDetail && <p className="mt-1 text-[13px]">{job.stageDetail}</p>}
                        {job?.status === "failed" && (
                            <p className="mt-1 text-[13px] text-red-700">
                                {job.errorMessage}
                                <button type="button" className="ml-2 underline" onClick={() => void retryJob(job.id)}>Retry</button>
                            </p>
                        )}
                    </div>
                )}
            </div>

            <div className="flex min-h-0 flex-1 gap-3">
                <button type="button" className="btn-liquid h-fit rounded-xl px-3 py-2 text-sm md:hidden" onClick={() => setDrawer(true)}>
                    Flows
                </button>
                <aside className={
                    "glass-panel absolute inset-y-0 left-0 z-20 w-72 overflow-y-auto rounded-none border-r p-3 md:static md:rounded-3xl " +
                    (drawer ? "" : "hidden md:block")
                }>
                    <div className="mb-2 flex justify-between md:hidden">
                        <span className="font-semibold">Flows</span>
                        <button type="button" onClick={() => setDrawer(false)}>Close</button>
                    </div>
                    <input
                        aria-label="Search flows"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        className="input-liquid mb-3 w-full rounded-xl px-3 py-2 text-sm"
                        placeholder="Search flows"
                    />
                    {flows === null && <div className="h-16 animate-pulse rounded-xl bg-slate-200" />}
                    {error && <p className="text-[13px] text-red-700">{error}</p>}
                    {flows && flows.length === 0 && <p className="text-[13px] text-muted">No flows were found.</p>}
                    <h3 className="text-sm font-semibold">Main flows</h3>
                    <ul className="mt-1 flex flex-col gap-1">
                        {main.map((flow) => (
                            <li key={flow.id}>
                                <button type="button" className="w-full rounded-xl px-2 py-1 text-left hover:bg-slate-100" onClick={() => void load(flow.id)}>
                                    <span className="block font-medium">{flow.title}</span>
                                    <span className="block text-[13px] text-muted">{flow.summary}</span>
                                    <span className="text-[13px] text-primary">{flow.layers.map((lane) => LANE_MARK[lane] ?? "").join(" ")}</span>
                                    {flow.gapCount > 0 && <span className="ml-2 rounded bg-amber-100 px-1 text-amber-800">{flow.gapCount} missing links</span>}
                                </button>
                            </li>
                        ))}
                    </ul>
                    <button type="button" className="mt-3 text-sm font-semibold" onClick={() => setOthersOpen((value) => !value)}>
                        Other flows {othersOpen ? "−" : "+"}
                    </button>
                    {othersOpen && other.map((flow) => (
                        <button key={flow.id} type="button" className="mt-1 block w-full rounded-xl px-2 py-1 text-left hover:bg-slate-100" onClick={() => void load(flow.id)}>
                            <span className="block font-medium">{flow.title}</span>
                            <span className="block text-[13px] text-muted">{flow.summary}</span>
                            {flow.gapCount > 0 && <span className="rounded bg-amber-100 px-1 text-[13px] text-amber-800">{flow.gapCount} missing links</span>}
                        </button>
                    ))}
                </aside>
                <div className="relative min-h-0 min-w-0 flex-1 rounded-3xl border border-slate-200 bg-white">
                    {!detail && !detailError && <p className="p-4 text-sm text-muted">Select a flow.</p>}
                    {detailError && <p className="p-4 text-sm text-red-700">{detailError}</p>}
                    {detail && (
                        <>
                            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-2 text-sm">
                                <button type="button" onClick={() => setPlaying((value) => !value)}>{playing ? "Pause" : "Play"}</button>
                                <button type="button" onClick={() => setIndex((value) => moveIndex(value, items.length, 1))}>Step</button>
                                <button type="button" onClick={() => { setIndex(0); setPlaying(false); }}>Restart</button>
                                {[1, 2].map((value) => (
                                    <button key={value} type="button" onClick={() => setSpeed(value)}>{value}x</button>
                                ))}
                            </div>
                            <div className="h-[calc(100%-41px)]">
                                <ReactFlowProvider>
                                    <Canvas
                                        nodes={nodes}
                                        edges={edges}
                                        activeId={items[index]?.id ?? ""}
                                        playing={playing}
                                        onNodeClick={(id) => {
                                            if (!id || id.startsWith("lane:")) {
                                                setSelected("");
                                                return;
                                            }
                                            if (detail.groups.some((group) => group.id === id)) {
                                                setExpanded((current) => {
                                                    const next = new Set(current);
                                                    if (next.has(id)) {
                                                        next.delete(id);
                                                    } else {
                                                        next.add(id);
                                                    }
                                                    return next;
                                                });
                                                return;
                                            }
                                            const step = detail.steps.find((item) => item.id === id);
                                            if (step && (step.lane === "page" || step.lane === "service")) {
                                                setShown((current) => {
                                                    const next = new Set(current);
                                                    if (next.has(id)) {
                                                        next.delete(id);
                                                    } else {
                                                        next.add(id);
                                                    }
                                                    return next;
                                                });
                                            }
                                            void openNode(id);
                                        }}
                                    />
                                </ReactFlowProvider>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </section>
    );
}
