import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fetchSource, fetchWorkflow, fetchWorkflows } from "../api";
import {
    advance,
    canvasSize,
    edgeIsUncertain,
    edgePath,
    initialPlayback,
    layoutWorkflow,
    markerPosition,
    pathStepKeys,
    prefersReducedMotion,
    preferredPath,
    type PlaybackState
} from "../coremation";
import {
    groupJourneys,
    HONESTY_NOTE,
    journeyHeadline,
    pathLabel,
    stepSentence,
    summaryTitle
} from "../coreFlow";
import type {
    Workflow,
    WorkflowListResponse,
    WorkflowPath,
    WorkflowStep
} from "../workflow";

type Status = "loading" | "ready" | "empty" | "error";

const buttonClass =
    "rounded border border-neutral-800 px-2 py-1 text-xs text-neutral-300 " +
    "hover:border-white hover:text-white disabled:opacity-40";

/**
 * Coremation (Build 8.1) — business-journey explorer.
 *
 * Three columns: the app's own sidebar (outside this component) · the selected
 * journey · the list of discovered journeys. Technical call paths are
 * collapsed under "More technical paths"; steps are described in plain
 * language and the journey animates automatically.
 */
export default function CoremationView({ repository }: { repository: string }) {

    const [list, setList] = useState<WorkflowListResponse | null>(null);
    const [workflow, setWorkflow] = useState<Workflow | null>(null);
    const [workflowId, setWorkflowId] = useState("");
    const [pathId, setPathId] = useState("");
    const [selectedKey, setSelectedKey] = useState("");
    const [playback, setPlayback] = useState<PlaybackState>(initialPlayback(""));
    const [status, setStatus] = useState<Status>("loading");
    const [message, setMessage] = useState("");
    const [showTechnical, setShowTechnical] = useState(false);
    const [replayKey, setReplayKey] = useState(0);

    const [source, setSource] = useState<{
        startLine: number;
        lines: string[];
    } | null>(null);
    const [sourceBusy, setSourceBusy] = useState(false);
    const [sourceError, setSourceError] = useState("");

    const frameRef = useRef<number | null>(null);
    const lastTickRef = useRef(0);

    const reducedMotion = useMemo(
        () =>
            prefersReducedMotion(
                typeof window !== "undefined" ? window.matchMedia : undefined
            ),
        []
    );

    const groups = useMemo(
        () => groupJourneys(list?.workflows ?? []),
        [list]
    );

    /* ---------------- load the journey list ---------------- */

    const loadList = useCallback(async () => {

        setStatus("loading");
        setMessage("");

        try {

            const response = await fetchWorkflows(repository);
            setList(response);

            if (response.count === 0) {
                setWorkflow(null);
                setStatus("empty");
                return;
            }

            const first =
                groupJourneys(response.workflows).primary[0] ??
                response.workflows[0];

            setWorkflowId(first.id);

        } catch (error) {
            setStatus("error");
            setMessage((error as Error).message);
        }

    }, [repository]);

    useEffect(() => {
        void loadList();
    }, [loadList]);

    /* ---------------- load the selected journey ---------------- */

    useEffect(() => {

        if (workflowId === "") {
            return;
        }

        let cancelled = false;
        setStatus("loading");
        setMessage("");

        fetchWorkflow(repository, workflowId)
            .then((loaded) => {
                if (cancelled) {
                    return;
                }
                setWorkflow(loaded);
                setStatus("ready");
            })
            .catch((error) => {
                if (!cancelled) {
                    setStatus("error");
                    setMessage((error as Error).message);
                }
            });

        return () => {
            cancelled = true;
        };

    }, [repository, workflowId]);

    const currentPath: WorkflowPath | undefined = useMemo(
        () => workflow?.paths.find((path) => path.id === pathId),
        [workflow, pathId]
    );

    const stepKeys = useMemo(() => pathStepKeys(currentPath), [currentPath]);

    /* ---------------- reset + auto-play when the journey/path changes ---------------- */

    useEffect(() => {

        if (!workflow) {
            return;
        }

        const path = preferredPath(workflow);

        setPathId(path?.id ?? "");
        setSelectedKey(path?.stepKeys[0] ?? workflow.entryKey);
        setSource(null);
        setSourceError("");
        setPlayback({
            ...initialPlayback(path?.id ?? "", 1),
            playing: !reducedMotion
        });

    }, [workflow, replayKey, reducedMotion]);

    /* Path switches restart the animation too. */
    useEffect(() => {
        if (workflow) {
            setPlayback((state) => ({
                ...initialPlayback(state.pathId, state.speed),
                playing: !reducedMotion
            }));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathId]);

    /* ---------------- animation clock — no network, no model ---------------- */

    useEffect(() => {

        if (!playback.playing || reducedMotion || stepKeys.length === 0) {
            return;
        }

        lastTickRef.current = performance.now();

        const tick = (now: number) => {
            const elapsed = now - lastTickRef.current;
            lastTickRef.current = now;
            setPlayback((state) => advance(state, stepKeys.length, elapsed));
            frameRef.current = requestAnimationFrame(tick);
        };

        frameRef.current = requestAnimationFrame(tick);

        return () => {
            if (frameRef.current !== null) {
                cancelAnimationFrame(frameRef.current);
                frameRef.current = null;
            }
        };

    }, [playback.playing, reducedMotion, stepKeys.length]);

    /* keep the highlighted step in sync with the marker */
    useEffect(() => {
        const key = stepKeys[playback.index];
        if (key) {
            setSelectedKey(key);
        }
    }, [playback.index, stepKeys]);

    /* ---------------- selected step + source ---------------- */

    const selected: WorkflowStep | null =
        workflow?.steps.find((step) => step.key === selectedKey) ?? null;

    const selectStep = useCallback(
        (key: string) => {
            setSelectedKey(key);
            const index = stepKeys.indexOf(key);
            setPlayback((state) => ({
                ...state,
                playing: false,
                index: index >= 0 ? index : state.index,
                progress: 0
            }));
        },
        [stepKeys]
    );

    const openSource = useCallback(async () => {

        if (!selected) {
            return;
        }

        setSourceBusy(true);
        setSourceError("");
        setSource(null);

        try {
            const start = Math.max(1, selected.line - 3);
            const slice = await fetchSource(
                repository,
                selected.filePath,
                start,
                selected.line + 30
            );
            setSource({ startLine: slice.startLine, lines: slice.lines });
        } catch (error) {
            setSourceError((error as Error).message);
        } finally {
            setSourceBusy(false);
        }

    }, [repository, selected]);

    /* ---------------- derived render data ---------------- */

    const positions = useMemo(
        () => (workflow ? layoutWorkflow(workflow) : new Map()),
        [workflow]
    );
    const size = useMemo(() => canvasSize(positions), [positions]);
    const marker = useMemo(
        () => markerPosition(positions, stepKeys, playback),
        [positions, stepKeys, playback]
    );
    const activeKeys = new Set(stepKeys.slice(0, playback.index + 1));

    const headline = useMemo(
        () => (workflow ? journeyHeadline(workflow) : null),
        [workflow]
    );

    const textVersion =
        workflow && currentPath
            ? currentPath.stepKeys
                  .map((key) => workflow.steps.find((step) => step.key === key))
                  .filter((step): step is WorkflowStep => Boolean(step))
                  .map(
                      (step, index) =>
                          `${index + 1}. ${stepSentence(step)} (${
                              step.filePath.split("/").pop() ?? ""
                          }:${step.line})`
                  )
                  .join("\n")
            : "";

    /* ---------------- states ---------------- */

    if (status === "loading") {
        return (
            <div
                className="flex h-full items-center justify-center text-sm text-neutral-500"
                role="status"
            >
                Building the journey from the code…
            </div>
        );
    }

    if (status === "error") {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center">
                <p className="text-sm text-red-400" role="alert">{message}</p>
                <button className={buttonClass} onClick={() => void loadList()}>
                    Try again
                </button>
            </div>
        );
    }

    if (status === "empty" || !workflow || !headline) {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
                <p className="text-sm text-neutral-300">
                    No user-facing journey was found in this repository.
                </p>
                <p className="max-w-md text-xs text-neutral-500">
                    {list?.evidenceVersion === "none"
                        ? "This graph predates workflow evidence. Re-analyse the repository to discover journeys."
                        : "Coremation only shows paths the code actually supports."}
                </p>
            </div>
        );
    }

    return (
        <div className="flex h-full min-h-0">
            {/* centre — the selected journey */}
            <section className="flex min-w-0 flex-1 flex-col">
                <header className="border-b border-neutral-800 px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2 className="truncate text-base font-semibold text-white">
                                {headline.title}
                            </h2>
                            <p className="mt-0.5 truncate text-xs text-neutral-400">
                                {headline.summary}
                            </p>
                        </div>
                        <button
                            className={buttonClass}
                            onClick={() => setReplayKey((value) => value + 1)}
                        >
                            Replay journey
                        </button>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-neutral-600">
                        <span>{HONESTY_NOTE}</span>
                        {workflow.paths.length > 1 && (
                            <select
                                className="rounded border border-neutral-800 bg-neutral-950 px-2 py-0.5 text-[11px] text-white"
                                aria-label="Outcome path"
                                value={pathId}
                                onChange={(event) => setPathId(event.target.value)}
                            >
                                {workflow.paths.map((path) => (
                                    <option key={path.id} value={path.id}>
                                        {pathLabel(path)}
                                    </option>
                                ))}
                            </select>
                        )}
                    </div>

                    {workflow.provenance.truncated && (
                        <p className="mt-1 text-[10px] text-amber-400" role="note">
                            This journey was cut short by a size limit.
                        </p>
                    )}
                </header>

                <div className="min-h-0 flex-1 overflow-auto bg-black">
                    <svg
                        width={size.width}
                        height={size.height}
                        viewBox={`0 0 ${size.width} ${size.height}`}
                        role="img"
                        aria-label={headline.title}
                    >
                        <defs>
                            <marker
                                id="journey-arrow"
                                markerWidth="8"
                                markerHeight="8"
                                refX="7"
                                refY="4"
                                orient="auto"
                            >
                                <path d="M0,0 L8,4 L0,8 z" fill="#525252" />
                            </marker>
                        </defs>

                        {workflow.edges.map((edge, index) => {
                            const d = edgePath(positions, edge);
                            if (!d) {
                                return null;
                            }
                            const onPath =
                                activeKeys.has(edge.from) && activeKeys.has(edge.to);
                            return (
                                <path
                                    key={`${edge.from}->${edge.to}:${index}`}
                                    d={d}
                                    fill="none"
                                    stroke={onPath ? "#ffffff" : "#3f3f3f"}
                                    strokeWidth={onPath ? 1.8 : 1}
                                    strokeDasharray={
                                        edgeIsUncertain(edge) ? "5 4" : undefined
                                    }
                                    markerEnd="url(#journey-arrow)"
                                />
                            );
                        })}

                        {workflow.steps.map((step) => {
                            const position = positions.get(step.key);
                            if (!position) {
                                return null;
                            }

                            const isSelected = step.key === selectedKey;
                            const isActive = activeKeys.has(step.key);
                            const sentence = stepSentence(step);
                            const subtitle = step.condition
                                ? `If ${step.condition}`
                                : step.evidence !== "resolved"
                                  ? "Uncertain link"
                                  : "";

                            return (
                                <g
                                    key={step.key}
                                    transform={`translate(${position.x}, ${position.y})`}
                                    role="button"
                                    tabIndex={0}
                                    aria-label={`${sentence} — ${step.filePath}:${step.line}`}
                                    aria-pressed={isSelected}
                                    style={{ cursor: "pointer" }}
                                    onClick={() => selectStep(step.key)}
                                    onKeyDown={(event) => {
                                        if (
                                            event.key === "Enter" ||
                                            event.key === " "
                                        ) {
                                            event.preventDefault();
                                            selectStep(step.key);
                                        }
                                    }}
                                >
                                    <title>{`${sentence} — ${step.filePath}:${step.line}`}</title>
                                    <rect
                                        width={position.width}
                                        height={position.height}
                                        rx={10}
                                        fill={isSelected ? "#f5f5f5" : "#0a0a0a"}
                                        stroke={
                                            step.kind === "error"
                                                ? "#7f1d1d"
                                                : isActive || isSelected
                                                  ? "#ffffff"
                                                  : "#333333"
                                        }
                                        strokeWidth={isSelected ? 2 : 1}
                                        strokeDasharray={
                                            step.evidence !== "resolved"
                                                ? "4 3"
                                                : undefined
                                        }
                                    />
                                    <text
                                        x={10}
                                        y={24}
                                        fontSize={11}
                                        fill={isSelected ? "#000000" : "#e5e5e5"}
                                    >
                                        {sentence.length > 24
                                            ? `${sentence.slice(0, 23)}…`
                                            : sentence}
                                    </text>
                                    {subtitle !== "" && (
                                        <text
                                            x={10}
                                            y={41}
                                            fontSize={9}
                                            fill={isSelected ? "#525252" : "#737373"}
                                        >
                                            {subtitle.length > 28
                                                ? `${subtitle.slice(0, 27)}…`
                                                : subtitle}
                                        </text>
                                    )}
                                </g>
                            );
                        })}

                        {marker && (
                            <g aria-hidden="true">
                                <circle cx={marker.x} cy={marker.y} r={7} fill="#ffffff" />
                                <circle
                                    cx={marker.x}
                                    cy={marker.y}
                                    r={12}
                                    fill="none"
                                    stroke="#ffffff"
                                    strokeOpacity={0.35}
                                />
                            </g>
                        )}
                    </svg>
                </div>

                {/* one compact line for the selected step */}
                <div className="border-t border-neutral-800 px-4 py-2 text-xs">
                    {selected ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-neutral-300">
                                {stepSentence(selected)}
                            </span>
                            <span className="flex items-center gap-2 text-[10px] text-neutral-500">
                                <span>
                                    {selected.filePath.split("/").pop()}:
                                    {selected.line}
                                </span>
                                <button
                                    className={buttonClass}
                                    onClick={() => void openSource()}
                                    disabled={sourceBusy}
                                >
                                    {sourceBusy ? "Loading…" : "View code"}
                                </button>
                            </span>
                        </div>
                    ) : (
                        <span className="text-neutral-500">
                            Select a step to see what it does.
                        </span>
                    )}

                    {sourceError !== "" && (
                        <p role="alert" className="mt-1 text-[10px] text-red-400">
                            {sourceError}
                        </p>
                    )}

                    {source && (
                        <pre className="mt-2 max-h-40 overflow-auto rounded border border-neutral-800 bg-neutral-950 p-2 text-[10px] leading-snug text-neutral-300">
                            {source.lines
                                .map(
                                    (line, index) =>
                                        `${source.startLine + index}: ${line}`
                                )
                                .join("\n")}
                        </pre>
                    )}
                </div>

                <details className="px-4 pb-2">
                    <summary className="cursor-pointer text-[10px] text-neutral-500">
                        Read this journey as text
                    </summary>
                    <pre className="whitespace-pre-wrap text-[10px] text-neutral-400">
                        {textVersion}
                    </pre>
                </details>
            </section>

            {/* right — discovered journeys */}
            <aside className="w-72 shrink-0 overflow-y-auto border-l border-neutral-800 bg-black p-3">
                <p className="mb-2 text-[10px] uppercase tracking-wide text-neutral-500">
                    Journeys in this repository
                </p>

                {groups.primary.length === 0 ? (
                    <p className="text-xs text-neutral-500">
                        No user-facing journeys found.
                    </p>
                ) : (
                    <ul className="space-y-1">
                        {groups.primary.map((entry) => (
                            <li key={entry.id}>
                                <button
                                    className={
                                        "block w-full rounded border px-2 py-1 text-left " +
                                        (entry.id === workflowId
                                            ? "border-white bg-neutral-950 text-white"
                                            : "border-neutral-900 text-neutral-400 hover:border-neutral-700 hover:text-white")
                                    }
                                    onClick={() => setWorkflowId(entry.id)}
                                >
                                    <span className="block truncate text-xs">
                                        {summaryTitle(entry)}
                                    </span>
                                    <span className="block text-[10px] text-neutral-500">
                                        {entry.stepCount} steps
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}

                {groups.technical.length > 0 && (
                    <div className="mt-3 border-t border-neutral-900 pt-2">
                        <button
                            className="w-full rounded border border-neutral-900 px-2 py-1 text-left text-[11px] text-neutral-500 hover:border-neutral-700 hover:text-white"
                            onClick={() => setShowTechnical((value) => !value)}
                        >
                            {showTechnical ? "Hide" : "More technical paths"} (
                            {groups.technical.length})
                        </button>

                        {showTechnical && (
                            <ul className="mt-1 space-y-1">
                                {groups.technical.map((entry) => (
                                    <li key={entry.id}>
                                        <button
                                            className={
                                                "block w-full rounded border px-2 py-1 text-left text-[11px] " +
                                                (entry.id === workflowId
                                                    ? "border-neutral-600 text-white"
                                                    : "border-neutral-900 text-neutral-500 hover:border-neutral-700 hover:text-neutral-200")
                                            }
                                            onClick={() => setWorkflowId(entry.id)}
                                        >
                                            <span className="block truncate">
                                                {summaryTitle(entry)}
                                            </span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>
                )}

                <p className="mt-3 text-[10px] leading-snug text-neutral-600">
                    {HONESTY_NOTE}
                </p>
            </aside>
        </div>
    );
}
