import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
    PointerEvent as ReactPointerEvent,
    WheelEvent as ReactWheelEvent
} from "react";

import { fetchJourneys, fetchSource } from "../api";
import {
    categoryLabel,
    HONESTY_NOTE,
    layoutJourney,
    type JourneyNode
} from "../coreFlow";
import type {
    Journey,
    JourneyEdge,
    JourneyListResponse,
    JourneyStage
} from "../workflow";

type Status = "loading" | "ready" | "empty" | "error";

const buttonClass =
    "rounded border border-neutral-800 px-2 py-1 text-xs text-neutral-300 " +
    "hover:border-white hover:text-white disabled:opacity-40";

function edgePathOf(from: JourneyNode, to: JourneyNode): string {
    const sx = from.x + from.width;
    const sy = from.y + from.height / 2;
    const tx = to.x;
    const ty = to.y + to.height / 2;
    const mid = Math.max(32, (tx - sx) / 2);
    return `M ${sx} ${sy} C ${sx + mid} ${sy} ${tx - mid} ${ty} ${tx} ${ty}`;
}

/**
 * Coremation (Build 8.2) — business-journey concept map.
 *
 * Left: the app's own repository sidebar (outside this component).
 * Centre: the selected journey as a pannable/zoomable, animated concept map.
 * Right: the discovered journeys.
 */
export default function CoremationView({ repository }: { repository: string }) {

    const [list, setList] = useState<JourneyListResponse | null>(null);
    const [journey, setJourney] = useState<Journey | null>(null);
    const [status, setStatus] = useState<Status>("loading");
    const [message, setMessage] = useState("");

    const [selectedStageId, setSelectedStageId] = useState("");
    const [cardOpen, setCardOpen] = useState(false);
    const [replayKey, setReplayKey] = useState(0);
    const [activeIndex, setActiveIndex] = useState(0);

    const [view, setView] = useState({ x: 0, y: 0, k: 1 });
    const dragRef = useRef<{ x: number; y: number } | null>(null);

    const [source, setSource] = useState<{ startLine: number; lines: string[] } | null>(null);
    const [sourceBusy, setSourceBusy] = useState(false);
    const [sourceError, setSourceError] = useState("");

    const reducedMotion = useMemo(
        () =>
            typeof window !== "undefined" &&
            typeof window.matchMedia === "function" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches === true,
        []
    );

    const layout = useMemo(
        () => (journey ? layoutJourney(journey) : null),
        [journey]
    );

    const load = useCallback(async () => {

        setStatus("loading");
        setMessage("");

        try {
            const response = await fetchJourneys(repository);
            setList(response);

            if (response.count === 0 || response.journeys.length === 0) {
                setJourney(null);
                setStatus("empty");
                return;
            }

            setJourney(response.journeys[0]);
            setStatus("ready");

        } catch (error) {
            setStatus("error");
            setMessage((error as Error).message);
        }

    }, [repository]);

    useEffect(() => {
        void load();
    }, [load]);

    /* reset selection when the journey changes */
    useEffect(() => {
        setSelectedStageId("");
        setCardOpen(false);
        setSource(null);
        setSourceError("");
        setView({ x: 0, y: 0, k: 1 });
        setActiveIndex(0);
    }, [journey]);

    /* play the journey once (reduced-motion shows the final state) */
    useEffect(() => {

        if (!journey || !layout) {
            return;
        }

        if (reducedMotion) {
            setActiveIndex(Math.max(0, layout.order.length - 1));
            return;
        }

        let index = 0;
        setActiveIndex(0);

        const timer = window.setInterval(() => {
            index += 1;
            if (index >= layout.order.length) {
                window.clearInterval(timer);
                setActiveIndex(layout.order.length - 1);
                return;
            }
            setActiveIndex(index);
        }, 700);

        return () => window.clearInterval(timer);

    }, [journey, layout, replayKey, reducedMotion]);

    const stagesById = useMemo(() => {
        const map = new Map<string, JourneyStage>();
        for (const stage of journey?.stages ?? []) {
            map.set(stage.id, stage);
        }
        return map;
    }, [journey]);

    const activeStageId = layout?.order[activeIndex] ?? "";

    const selected = selectedStageId ? stagesById.get(selectedStageId) ?? null : null;

    const neighbours = useMemo(() => {
        if (!journey || !selectedStageId) {
            return { before: [], after: [] };
        }
        const before = journey.edges
            .filter((edge) => edge.targetStageId === selectedStageId)
            .map((edge) => stagesById.get(edge.sourceStageId)?.label)
            .filter((label): label is string => Boolean(label));
        const after = journey.edges
            .filter((edge) => edge.sourceStageId === selectedStageId)
            .map((edge) => stagesById.get(edge.targetStageId)?.label)
            .filter((label): label is string => Boolean(label));
        return { before, after };
    }, [journey, selectedStageId, stagesById]);

    const openStage = useCallback((stage: JourneyStage) => {
        setSelectedStageId(stage.id);
        setCardOpen(true);
        setSource(null);
        setSourceError("");
    }, []);

    const openSource = useCallback(async () => {

        if (!selected || selected.sourceReferences.length === 0) {
            return;
        }

        const reference = selected.sourceReferences[0];

        setSourceBusy(true);
        setSourceError("");
        setSource(null);

        try {
            const slice = await fetchSource(
                repository,
                reference.filePath,
                reference.startLine,
                Math.min(reference.endLine, reference.startLine + 60)
            );
            setSource({ startLine: slice.startLine, lines: slice.lines });
        } catch (error) {
            setSourceError((error as Error).message);
        } finally {
            setSourceBusy(false);
        }

    }, [repository, selected]);

    /* ---- pan / zoom ---- */

    const onWheel = useCallback((event: ReactWheelEvent<SVGSVGElement>) => {
        event.preventDefault();
        setView((current) => {
            const k = Math.min(2.5, Math.max(0.4, current.k * (event.deltaY < 0 ? 1.15 : 0.87)));
            return { ...current, k };
        });
    }, []);

    const onPointerDown = useCallback((event: ReactPointerEvent<SVGRectElement>) => {
        dragRef.current = { x: event.clientX, y: event.clientY };
    }, []);

    const onPointerMove = useCallback((event: ReactPointerEvent<SVGSVGElement>) => {
        if (!dragRef.current) {
            return;
        }
        const dx = event.clientX - dragRef.current.x;
        const dy = event.clientY - dragRef.current.y;
        dragRef.current = { x: event.clientX, y: event.clientY };
        setView((current) => ({ ...current, x: current.x + dx, y: current.y + dy }));
    }, []);

    const onPointerUp = useCallback(() => {
        dragRef.current = null;
    }, []);

    /* ---- states ---- */

    if (status === "loading") {
        return (
            <div className="flex h-full items-center justify-center text-sm text-neutral-500" role="status">
                Building business journeys from the code…
            </div>
        );
    }

    if (status === "error") {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                <p className="text-sm text-red-400" role="alert">{message}</p>
                <button className={buttonClass} onClick={() => void load()}>Try again</button>
            </div>
        );
    }

    if (status === "empty" || !journey || !layout) {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                <p className="text-sm text-neutral-300">No business journey was found in this repository.</p>
                <p className="max-w-md text-xs text-neutral-500">
                    {list?.evidenceVersion === "none"
                        ? "This graph predates workflow evidence. Re-analyse the repository to discover journeys."
                        : "Coremation only shows journeys the code actually supports."}
                </p>
            </div>
        );
    }

    return (
        <div className="flex h-full min-h-0">
            {/* centre — concept map */}
            <section className="relative flex min-w-0 flex-1 flex-col">
                <header className="border-b border-neutral-800 px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2 className="truncate text-base font-semibold text-white">{journey.title}</h2>
                            <p className="mt-0.5 truncate text-xs text-neutral-400">{journey.description}</p>
                        </div>
                        <div className="flex items-center gap-2">
                            <button className={buttonClass} onClick={() => setView({ x: 0, y: 0, k: 1 })}>
                                Fit
                            </button>
                            <button className={buttonClass} onClick={() => setReplayKey((value) => value + 1)}>
                                Replay
                            </button>
                        </div>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-[10px] text-neutral-600">
                        <span>{HONESTY_NOTE}</span>
                        <span className="text-neutral-700">Drag to pan · scroll to zoom</span>
                        {journey.completeness === "partial" && (
                            <span className="text-amber-400" role="note">Partial: some links are uncertain.</span>
                        )}
                    </div>
                </header>

                <div className="relative min-h-0 flex-1 overflow-hidden bg-black">
                    <svg
                        width="100%"
                        height="100%"
                        viewBox={`0 0 ${layout.width} ${layout.height}`}
                        preserveAspectRatio="xMidYMid meet"
                        role="img"
                        aria-label={journey.title}
                        onWheel={onWheel}
                        onPointerMove={onPointerMove}
                        onPointerUp={onPointerUp}
                        onPointerLeave={onPointerUp}
                        style={{ touchAction: "none" }}
                    >
                        <defs>
                            <marker id="journey-arrow" markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto">
                                <path d="M0,0 L9,4.5 L0,9 z" fill="#525252" />
                            </marker>
                        </defs>

                        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
                            <rect
                                x={0}
                                y={0}
                                width={layout.width}
                                height={layout.height}
                                fill="transparent"
                                onPointerDown={onPointerDown}
                            />

                            {journey.edges.map((edge: JourneyEdge) => {
                                const from = layout.positions.get(edge.sourceStageId);
                                const to = layout.positions.get(edge.targetStageId);
                                if (!from || !to) {
                                    return null;
                                }
                                const active =
                                    edge.targetStageId === activeStageId ||
                                    edge.sourceStageId === activeStageId;
                                return (
                                    <path
                                        key={edge.id}
                                        d={edgePathOf(from, to)}
                                        fill="none"
                                        stroke={active ? "#ffffff" : "#3a3a3a"}
                                        strokeWidth={active ? 2 : 1.2}
                                        strokeDasharray={
                                            edge.relationshipType === "branch" ? "6 4" : undefined
                                        }
                                        markerEnd="url(#journey-arrow)"
                                    />
                                );
                            })}

                            {journey.stages.map((stage) => {
                                const position = layout.positions.get(stage.id);
                                if (!position) {
                                    return null;
                                }
                                const isSelected = stage.id === selectedStageId;
                                const isActive = stage.id === activeStageId;

                                return (
                                    <g
                                        key={stage.id}
                                        transform={`translate(${position.x}, ${position.y})`}
                                        role="button"
                                        tabIndex={0}
                                        aria-label={stage.label}
                                        aria-pressed={isSelected}
                                        style={{ cursor: "pointer" }}
                                        onClick={() => openStage(stage)}
                                        onKeyDown={(event) => {
                                            if (event.key === "Enter" || event.key === " ") {
                                                event.preventDefault();
                                                openStage(stage);
                                            }
                                        }}
                                    >
                                        <rect
                                            width={position.width}
                                            height={position.height}
                                            rx={12}
                                            fill={isSelected ? "#f5f5f5" : isActive ? "#141414" : "#0a0a0a"}
                                            stroke={
                                                stage.category === "decision"
                                                    ? "#b45309"
                                                    : stage.category === "outcome"
                                                      ? "#047857"
                                                      : isSelected || isActive
                                                        ? "#ffffff"
                                                        : "#333333"
                                            }
                                            strokeWidth={isSelected ? 2.2 : 1.2}
                                        />
                                        <text x={12} y={20} fontSize={9} fill={isSelected ? "#525252" : "#8a8a8a"}>
                                            {categoryLabel(stage.category)}
                                        </text>
                                        <text x={12} y={42} fontSize={13} fontWeight={600} fill={isSelected ? "#000000" : "#f5f5f5"}>
                                            {stage.label.length > 24 ? `${stage.label.slice(0, 23)}…` : stage.label}
                                        </text>
                                        <text x={12} y={62} fontSize={9} fill={isSelected ? "#525252" : "#737373"}>
                                            {stage.description.length > 32 ? `${stage.description.slice(0, 31)}…` : stage.description}
                                        </text>
                                        <text x={12} y={78} fontSize={8.5} fill={isSelected ? "#6b6b6b" : "#5f5f5f"}>
                                            {stage.sourceReferences[0]
                                                ? `${stage.sourceReferences[0].filePath.split("/").pop()}:${stage.sourceReferences[0].startLine}`
                                                : ""}
                                        </text>
                                    </g>
                                );
                            })}
                        </g>
                    </svg>

                    {/* explanation card */}
                    {cardOpen && selected && (
                        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/60 p-4">
                            <div className="max-h-full w-full max-w-lg overflow-y-auto rounded-xl border border-neutral-700 bg-neutral-950 p-5 shadow-2xl">
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <p className="text-[10px] uppercase tracking-wide text-neutral-500">
                                            {categoryLabel(selected.category)}
                                        </p>
                                        <h3 className="mt-1 text-lg font-semibold text-white">{selected.label}</h3>
                                    </div>
                                    <button
                                        className={buttonClass}
                                        onClick={() => setCardOpen(false)}
                                        aria-label="Close explanation"
                                    >
                                        Close
                                    </button>
                                </div>

                                <p className="mt-3 text-sm text-neutral-300">{selected.description}</p>

                                <dl className="mt-3 space-y-1 text-xs text-neutral-400">
                                    <div>
                                        <dt className="text-neutral-600">Before</dt>
                                        <dd>{neighbours.before.join(", ") || "—"}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-neutral-600">After</dt>
                                        <dd>{neighbours.after.join(", ") || "—"}</dd>
                                    </div>
                                </dl>

                                <div className="mt-3 space-y-1 text-[11px] text-neutral-500">
                                    <p className="text-neutral-600">Evidence</p>
                                    {selected.sourceReferences.map((reference, index) => (
                                        <p key={index}>
                                            {reference.filePath}:{reference.startLine}
                                            {reference.endLine > reference.startLine ? `–${reference.endLine}` : ""}
                                        </p>
                                    ))}
                                </div>

                                <div className="mt-3 flex items-center gap-2">
                                    <button className={buttonClass} onClick={() => void openSource()} disabled={sourceBusy}>
                                        {sourceBusy ? "Loading…" : "View code"}
                                    </button>
                                </div>

                                {sourceError !== "" && (
                                    <p role="alert" className="mt-2 text-[10px] text-red-400">{sourceError}</p>
                                )}

                                {source && (
                                    <pre className="mt-2 max-h-52 overflow-auto rounded border border-neutral-800 bg-black p-2 text-[10px] leading-snug text-neutral-300">
                                        {source.lines.map((line, index) => `${source.startLine + index}: ${line}`).join("\n")}
                                    </pre>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </section>

            {/* right — discovered journeys */}
            <aside className="w-72 shrink-0 overflow-y-auto border-l border-neutral-800 bg-black p-3">
                <p className="mb-2 text-[10px] uppercase tracking-wide text-neutral-500">
                    Journeys in this repository
                </p>

                <ul className="space-y-1">
                    {(list?.journeys ?? []).map((entry) => (
                        <li key={entry.id}>
                            <button
                                className={
                                    "block w-full rounded border px-2 py-1 text-left " +
                                    (entry.id === journey.id
                                        ? "border-white bg-neutral-950 text-white"
                                        : "border-neutral-900 text-neutral-400 hover:border-neutral-700 hover:text-white")
                                }
                                onClick={() => setJourney(entry)}
                            >
                                <span className="block truncate text-xs">{entry.title}</span>
                                <span className="block text-[10px] text-neutral-500">
                                    {entry.stages.length} stages
                                    {entry.completeness === "partial" ? " · partial" : ""}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>

                <p className="mt-3 text-[10px] leading-snug text-neutral-600">{HONESTY_NOTE}</p>
            </aside>
        </div>
    );
}
