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
    "btn-liquid rounded-xl px-2.5 py-1 text-xs font-medium";

const SPEEDS = [0.5, 1, 2];
const CARD_WIDTH = 320;

function edgePathOf(from: JourneyNode, to: JourneyNode): string {
    const sx = from.x + from.width;
    const sy = from.y + from.height / 2;
    const tx = to.x;
    const ty = to.y + to.height / 2;
    const mid = Math.max(32, (tx - sx) / 2);
    return `M ${sx} ${sy} C ${sx + mid} ${sy} ${tx - mid} ${ty} ${tx} ${ty}`;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
}

/**
 * Coremation (Build 8.3) — animated business-journey concept map.
 *
 * Centre: the selected journey as a glowing, live-flow concept map. Clicking a
 * point opens an animated card that describes it, shows the whole end-to-end
 * path in plain language, and closes again on a second click.
 * Right: the discovered journeys.
 */
export default function CoremationView({ repository }: { repository: string }) {

    const [list, setList] = useState<JourneyListResponse | null>(null);
    const [journey, setJourney] = useState<Journey | null>(null);
    const [status, setStatus] = useState<Status>("loading");
    const [message, setMessage] = useState("");

    const [selectedStageId, setSelectedStageId] = useState("");
    const [cardOpen, setCardOpen] = useState(false);
    const [cardClosing, setCardClosing] = useState(false);
    const [replayKey, setReplayKey] = useState(0);
    const [activeIndex, setActiveIndex] = useState(0);
    const [playing, setPlaying] = useState(true);
    const [speed, setSpeed] = useState(1);

    const [view, setView] = useState({ x: 0, y: 0, k: 1 });
    const [mapSize, setMapSize] = useState({ width: 0, height: 0 });
    const dragRef = useRef<{ x: number; y: number } | null>(null);
    const mapRef = useRef<HTMLDivElement | null>(null);
    const cardRef = useRef<HTMLDivElement | null>(null);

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
        setCardClosing(false);
        setSource(null);
        setSourceError("");
        setView({ x: 0, y: 0, k: 1 });
        setActiveIndex(0);
    }, [journey]);

    /* measure the map so the card can be anchored to its node */
    useEffect(() => {

        const element = mapRef.current;

        if (!element) {
            return;
        }

        const update = () =>
            setMapSize({
                width: element.clientWidth,
                height: element.clientHeight
            });

        update();

        if (typeof ResizeObserver !== "undefined") {
            const observer = new ResizeObserver(update);
            observer.observe(element);
            return () => observer.disconnect();
        }

        window.addEventListener("resize", update);
        return () => window.removeEventListener("resize", update);

    }, [journey, status]);

    /* restart the flow on a new journey / replay */
    useEffect(() => {

        if (!journey || !layout) {
            return;
        }

        setActiveIndex(0);

        if (reducedMotion) {
            setPlaying(false);
            setActiveIndex(Math.max(0, layout.order.length - 1));
            return;
        }

        setPlaying(true);

    }, [journey, layout, replayKey, reducedMotion]);

    /* advance the live flow while playing */
    useEffect(() => {

        if (!journey || !layout || reducedMotion || !playing) {
            return;
        }

        const last = layout.order.length - 1;

        const timer = window.setInterval(() => {
            setActiveIndex((index) => {
                if (index >= last) {
                    setPlaying(false);
                    return index;
                }
                return index + 1;
            });
        }, 700 / speed);

        return () => window.clearInterval(timer);

    }, [journey, layout, playing, speed, reducedMotion]);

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

    /* the whole flow, in plain language, split into chips */
    const flowChips = useMemo(() => {
        if (!journey) {
            return [];
        }
        return (journey.pathSentence ?? journey.description)
            .split(" → ")
            .map((part) => part.trim())
            .filter(Boolean);
    }, [journey]);

    const closeCard = useCallback(() => {

        if (!cardOpen) {
            return;
        }

        setCardClosing(true);

        window.setTimeout(() => {
            setCardOpen(false);
            setCardClosing(false);
        }, 150);

    }, [cardOpen]);

    const openStage = useCallback(
        (stage: JourneyStage) => {

            setSource(null);
            setSourceError("");

            if (cardOpen && selectedStageId === stage.id) {
                closeCard();
                return;
            }

            setSelectedStageId(stage.id);
            setCardClosing(false);
            setCardOpen(true);

        },
        [cardOpen, selectedStageId, closeCard]
    );

    /* Escape and click-outside close the card */
    useEffect(() => {

        if (!cardOpen) {
            return;
        }

        const onKey = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                closeCard();
            }
        };

        const onPointerDown = (event: PointerEvent) => {
            if (
                cardRef.current &&
                event.target instanceof Node &&
                !cardRef.current.contains(event.target)
            ) {
                closeCard();
            }
        };

        document.addEventListener("keydown", onKey);
        document.addEventListener("pointerdown", onPointerDown);

        return () => {
            document.removeEventListener("keydown", onKey);
            document.removeEventListener("pointerdown", onPointerDown);
        };

    }, [cardOpen, closeCard]);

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

    /* project a node's SVG position onto the measured map (for the card) */
    const cardAnchor = useMemo(() => {

        if (!selected || !layout) {
            return null;
        }

        const node = layout.positions.get(selected.id);

        if (!node || mapSize.width === 0 || mapSize.height === 0) {
            return null;
        }

        const scale = Math.min(
            mapSize.width / layout.width,
            mapSize.height / layout.height
        );
        const offsetX = (mapSize.width - layout.width * scale) / 2;
        const offsetY = (mapSize.height - layout.height * scale) / 2;

        const nodeX = offsetX + (node.x + node.width) * view.k * scale + view.x * scale;
        const nodeY =
            offsetY +
            (node.y + node.height / 2) * view.k * scale +
            view.y * scale;

        const flip = nodeX + CARD_WIDTH + 24 > mapSize.width;

        return {
            left: clamp(
                flip ? nodeX - 16 : nodeX + 16,
                8,
                Math.max(8, mapSize.width - (flip ? CARD_WIDTH : 0) - 8)
            ),
            top: clamp(nodeY, 120, Math.max(120, mapSize.height - 120)),
            flip
        };

    }, [selected, layout, mapSize, view]);

    /* the edge the live flow is currently travelling along */
    const activeEdge = useMemo(() => {

        if (!journey || !activeStageId) {
            return null;
        }

        const edge = journey.edges.find(
            (item) => item.sourceStageId === activeStageId
        );

        if (!edge) {
            return null;
        }

        const from = layout?.positions.get(edge.sourceStageId);
        const to = layout?.positions.get(edge.targetStageId);

        return from && to ? { edge, path: edgePathOf(from, to) } : null;

    }, [journey, activeStageId, layout]);

    /* ---- states ---- */

    if (status === "loading") {
        return (
            <div className="flex h-full items-center justify-center text-sm text-indigo-200/80" role="status">
                Building business journeys from the code…
            </div>
        );
    }

    if (status === "error") {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                <p className="text-sm text-red-300" role="alert">{message}</p>
                <button className={buttonClass} onClick={() => void load()}>Try again</button>
            </div>
        );
    }

    if (status === "empty" || !journey || !layout) {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                <p className="text-sm text-slate-200">No business journey was found in this repository.</p>
                <p className="max-w-md text-xs text-slate-400">
                    {list?.evidenceVersion === "none"
                        ? "This graph predates workflow evidence. Re-analyse the repository to discover journeys."
                        : "Coremation only shows journeys the code actually supports."}
                </p>
            </div>
        );
    }

    return (
        <div className="flex h-full min-h-0 flex-col lg:flex-row">
            {/* centre — concept map */}
            <section className="relative flex min-h-0 min-w-0 flex-1 flex-col">
                <header className="glass-nav border-b border-indigo-400/15 px-4 py-3 sm:px-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2 className="truncate bg-gradient-to-r from-white via-slate-100 to-indigo-200 bg-clip-text text-base font-semibold text-transparent">
                                {journey.title}
                            </h2>
                            <p className="mt-0.5 truncate text-xs text-slate-300">{journey.description}</p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <button
                                className="btn-liquid-primary rounded-xl px-3 py-1 text-xs font-medium"
                                onClick={() => {
                                    if (reducedMotion) {
                                        return;
                                    }
                                    if (activeIndex >= layout.order.length - 1) {
                                        setReplayKey((value) => value + 1);
                                        return;
                                    }
                                    setPlaying((value) => !value);
                                }}
                            >
                                {playing && activeIndex < layout.order.length - 1
                                    ? "Pause"
                                    : "Play"}
                            </button>
                            <button className={buttonClass} onClick={() => setReplayKey((value) => value + 1)}>
                                Replay
                            </button>
                            <div className="flex overflow-hidden rounded-full border border-white/10 bg-white/[0.03] p-0.5">
                                {SPEEDS.map((value) => (
                                    <button
                                        key={value}
                                        aria-label={`Speed ${value}x`}
                                        aria-pressed={speed === value}
                                        className={
                                            "rounded-full px-2.5 py-0.5 text-xs font-medium transition-all " +
                                            (speed === value
                                                ? "bg-indigo-500/30 text-white ring-1 ring-indigo-400/45"
                                                : "text-slate-400 hover:text-white")
                                        }
                                        onClick={() => setSpeed(value)}
                                    >
                                        {value}×
                                    </button>
                                ))}
                            </div>
                            <button className={buttonClass} onClick={() => setView({ x: 0, y: 0, k: 1 })}>
                                Fit
                            </button>
                        </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[10px] text-slate-400">
                        <span>{HONESTY_NOTE}</span>
                        <span className="text-slate-500">Drag to pan · scroll to zoom · click any step</span>
                        {journey.completeness === "partial" && (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-amber-300" role="note">
                                Partial: some links are uncertain.
                            </span>
                        )}
                    </div>
                </header>

                <div ref={mapRef} className="relative min-h-0 flex-1 overflow-hidden">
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
                                <path d="M0,0 L9,4.5 L0,9 z" fill="#818cf8" />
                            </marker>
                            <linearGradient id="journey-node-bg" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="rgba(99, 102, 241, 0.14)" />
                                <stop offset="100%" stopColor="rgba(8, 10, 20, 0.92)" />
                            </linearGradient>
                            <linearGradient id="journey-node-active" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="rgba(99, 102, 241, 0.34)" />
                                <stop offset="100%" stopColor="rgba(15, 20, 40, 0.96)" />
                            </linearGradient>
                            <filter id="journey-glow" x="-60%" y="-60%" width="220%" height="220%">
                                <feGaussianBlur stdDeviation="3.6" result="blur" />
                                <feMerge>
                                    <feMergeNode in="blur" />
                                    <feMergeNode in="SourceGraphic" />
                                </feMerge>
                            </filter>
                        </defs>

                        <g key={replayKey} transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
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
                                const isBranch = edge.relationshipType === "branch";
                                const drawIndex = layout.order.indexOf(
                                    edge.sourceStageId
                                );
                                return (
                                    <path
                                        key={edge.id}
                                        data-branch={isBranch ? "true" : undefined}
                                        className={
                                            "journey-edge " +
                                            (active ? "journey-edge-active " : "") +
                                            (!isBranch && !reducedMotion
                                                ? "journey-edge-draw"
                                                : "")
                                        }
                                        style={
                                            !isBranch && !reducedMotion
                                                ? {
                                                      animationDelay: `${Math.max(
                                                          0,
                                                          drawIndex
                                                      ) * 140}ms`
                                                  }
                                                : undefined
                                        }
                                        d={edgePathOf(from, to)}
                                        fill="none"
                                        stroke={active ? "#818cf8" : "rgba(129, 140, 248, 0.28)"}
                                        strokeWidth={active ? 2.4 : 1.4}
                                        strokeDasharray={isBranch ? "6 4" : undefined}
                                        markerEnd="url(#journey-arrow)"
                                    />
                                );
                            })}

                            {!reducedMotion && activeEdge && (
                                <circle r={5} fill="#c7d2fe" filter="url(#journey-glow)">
                                    <animateMotion
                                        dur={`${1.4 / speed}s`}
                                        repeatCount="indefinite"
                                        path={activeEdge.path}
                                    />
                                </circle>
                            )}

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
                                            rx={14}
                                            fill={
                                                isSelected
                                                    ? "#eef2ff"
                                                    : isActive
                                                      ? "url(#journey-node-active)"
                                                      : "url(#journey-node-bg)"
                                            }
                                            stroke={
                                                stage.category === "decision"
                                                    ? "#f59e0b"
                                                    : stage.category === "outcome"
                                                      ? "#10b981"
                                                      : isSelected
                                                        ? "#ffffff"
                                                        : isActive
                                                          ? "#818cf8"
                                                          : "rgba(129, 140, 248, 0.32)"
                                            }
                                            strokeWidth={isSelected || isActive ? 2.2 : 1.2}
                                            filter={isActive && !isSelected ? "url(#journey-glow)" : undefined}
                                        />
                                        <text x={12} y={20} fontSize={9} fontWeight={600} fill={isSelected ? "#4338ca" : "#a5b4fc"}>
                                            {categoryLabel(stage.category)}
                                        </text>
                                        <text x={12} y={42} fontSize={13} fontWeight={600} fill={isSelected ? "#0f172a" : "#f8fafc"}>
                                            {stage.label.length > 24 ? `${stage.label.slice(0, 23)}…` : stage.label}
                                        </text>
                                        <text x={12} y={64} fontSize={10} fill={isSelected ? "#475569" : "#cbd5e1"}>
                                            {stage.description.length > 36 ? `${stage.description.slice(0, 35)}…` : stage.description}
                                        </text>
                                    </g>
                                );
                            })}
                        </g>
                    </svg>

                    {/* explanation card — anchored, animated, toggles closed */}
                    {cardOpen && selected && (
                        <div
                            className="absolute z-20"
                            style={
                                cardAnchor
                                    ? {
                                          left: `${cardAnchor.left}px`,
                                          top: `${cardAnchor.top}px`,
                                          transform: cardAnchor.flip
                                              ? "translate(0, -50%)"
                                              : "translate(0, -50%)"
                                      }
                                    : {
                                          left: "50%",
                                          top: "50%",
                                          transform: "translate(-50%, -50%)"
                                      }
                            }
                        >
                            <div
                                ref={cardRef}
                                className={
                                    "glass-panel max-h-[70vh] overflow-y-auto rounded-2xl p-5 shadow-glass-indigo " +
                                    (cardClosing ? "journey-card-closing" : "journey-card")
                                }
                                style={{ width: `${CARD_WIDTH}px` }}
                            >
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                                            {categoryLabel(selected.category)}
                                        </p>
                                        <h3 className="mt-1 text-lg font-semibold text-white">{selected.label}</h3>
                                    </div>
                                    <button
                                        className={buttonClass}
                                        onClick={closeCard}
                                        aria-label="Close explanation"
                                    >
                                        Close
                                    </button>
                                </div>

                                <p className="mt-3 text-sm leading-relaxed text-slate-200">{selected.description}</p>
                                <p className="mt-2 text-sm leading-relaxed text-slate-300">
                                    {neighbours.before.length === 0
                                        ? "This is where the flow starts. "
                                        : `This comes after ${neighbours.before.join(" and ")}. `}
                                    {neighbours.after.length === 0
                                        ? "Nothing follows this step."
                                        : `Next, the flow goes to ${neighbours.after.join(" and ")}.`}
                                </p>

                                <div className="mt-3.5">
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">The whole flow</p>
                                    <div className="mt-1.5 flex flex-wrap items-center gap-x-1 gap-y-1 text-[11px]">
                                        {flowChips.map((part, index) => (
                                            <span key={index} className="flex items-center gap-1">
                                                {index > 0 && (
                                                    <span className="text-indigo-400">→</span>
                                                )}
                                                <span
                                                    className={
                                                        part === selected.label
                                                            ? "rounded-md bg-indigo-500/35 px-1.5 py-0.5 font-medium text-white ring-1 ring-indigo-400/50"
                                                            : "text-slate-300"
                                                    }
                                                >
                                                    {part}
                                                </span>
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <dl className="mt-3.5 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-xs">
                                    <div>
                                        <dt className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300/80">Comes from</dt>
                                        <dd className="mt-0.5 text-slate-200">{neighbours.before.join(", ") || "—"}</dd>
                                    </div>
                                    <div>
                                        <dt className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300/80">Goes to</dt>
                                        <dd className="mt-0.5 text-slate-200">{neighbours.after.join(", ") || "—"}</dd>
                                    </div>
                                </dl>

                                <div className="mt-3 flex items-center gap-2">
                                    <button className={buttonClass} onClick={() => void openSource()} disabled={sourceBusy}>
                                        {sourceBusy ? "Loading…" : "View code"}
                                    </button>
                                </div>

                                {sourceError !== "" && (
                                    <p role="alert" className="mt-2 text-[10px] text-red-300">{sourceError}</p>
                                )}

                                {source && (
                                    <pre className="mt-2 max-h-52 overflow-auto rounded-xl border border-indigo-400/20 bg-obsidian-950/90 p-2.5 text-[10px] leading-snug text-slate-200">
                                        {source.lines.map((line, index) => `${source.startLine + index}: ${line}`).join("\n")}
                                    </pre>
                                )}
                            </div>
                        </div>
                    )}
                </div>
            </section>

            {/* right — discovered core workflows */}
            <aside className="glass-panel max-h-56 w-full shrink-0 overflow-y-auto border-t border-indigo-400/15 p-3.5 lg:max-h-none lg:w-72 lg:border-l lg:border-t-0">
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
                    Core flows
                </p>
                <p className="mb-2.5 text-[10px] leading-snug text-slate-400">
                    The main paths a person takes through this repository.
                </p>

                <ul className="space-y-1.5">
                    {(list?.journeys ?? []).map((entry) => {
                        const active = entry.id === journey.id;
                        return (
                            <li key={entry.id}>
                                <button
                                    className={
                                        "block w-full rounded-xl border px-3 py-2 text-left transition-all duration-150 " +
                                        (active
                                            ? "border-indigo-400/50 bg-indigo-500/20 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                                            : "border-white/10 bg-white/[0.02] text-slate-300 hover:border-indigo-400/30 hover:bg-white/[0.05] hover:text-white")
                                    }
                                    onClick={() => setJourney(entry)}
                                >
                                    <span className="block truncate text-xs font-medium">{entry.title}</span>
                                    <span className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-slate-400">
                                        {entry.pathSentence || entry.description}
                                    </span>
                                </button>
                            </li>
                        );
                    })}
                </ul>

                <p className="mt-3 text-[10px] leading-snug text-slate-400">{HONESTY_NOTE}</p>
            </aside>
        </div>
    );
}
