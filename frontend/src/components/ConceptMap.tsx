import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";

import {
    buildConceptMap,
    connectedBoxIds,
    relationsFor,
    visibleBoxes,
    type FlowStepLike,
    type MapBox,
    type MapLayerId
} from "../conceptMap";
import type { GraphData } from "../types";

export interface ImpactView {
    hitIds: string[];
    reasons: Record<string, string>;
    suggested: Array<{ path: string; layer: string; reason: string }>;
}

interface Props {
    graph: GraphData;
    steps: FlowStepLike[];
    incomplete: boolean;
    impact: ImpactView | null;
}

interface Arrow {
    id: string;
    d: string;
    active: boolean;
}

export default function ConceptMap({ graph, steps, incomplete, impact }: Props) {
    const map = useMemo(() => buildConceptMap(graph, steps, incomplete), [graph, steps, incomplete]);
    const [selectedId, setSelectedId] = useState<string | null>(null);
    const [openLayers, setOpenLayers] = useState<Record<string, boolean>>({});
    const [scale, setScale] = useState(1);
    const [pan, setPan] = useState({ x: 24, y: 16 });
    const [arrows, setArrows] = useState<Arrow[]>([]);
    const frameRef = useRef<HTMLDivElement | null>(null);
    const boardRef = useRef<HTMLDivElement | null>(null);
    const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
    const panning = useRef(false);
    const skipSelect = useRef(false);

    const suggestedBoxes: MapBox[] = (impact?.suggested ?? []).map((file) => ({
        id: `new:${file.path}`,
        layer: (["routes", "pages", "components", "handlers", "endpoints", "controllers", "services", "data"].includes(file.layer)
            ? file.layer
            : "services") as MapLayerId,
        label: file.path.split("/").pop() || file.path,
        kind: "new (suggested)",
        file: file.path,
        startLine: 1,
        endLine: 1,
        nodeIds: []
    }));

    const allBoxes = [...map.layers.flatMap((layer) => layer.boxes), ...suggestedBoxes];
    const selected = allBoxes.find((box) => box.id === selectedId) ?? null;
    const hitIds = new Set(impact?.hitIds ?? []);
    const affected = (box: MapBox) =>
        hitIds.has(box.id) || box.nodeIds.some((id) => hitIds.has(id));
    const connected = selectedId ? connectedBoxIds(selectedId, map.edges) : null;
    const details = selected && !selected.id.startsWith("new:") ? relationsFor(selected, graph) : null;
    const impactOn = Boolean(impact);

    useEffect(() => {
        const board = boardRef.current;
        if (!board) {
            return;
        }

        const draw = () => {
            const boardBox = board.getBoundingClientRect();
            const next: Arrow[] = [];
            for (const edge of map.edges) {
                const from = board.querySelector(`[data-box="${cssEscape(edge.from)}"]`);
                const to = board.querySelector(`[data-box="${cssEscape(edge.to)}"]`);
                if (!(from instanceof HTMLElement) || !(to instanceof HTMLElement)) {
                    continue;
                }
                const a = from.getBoundingClientRect();
                const b = to.getBoundingClientRect();
                const x1 = (a.left + a.width / 2 - boardBox.left) / scale;
                const y1 = (a.bottom - boardBox.top) / scale;
                const x2 = (b.left + b.width / 2 - boardBox.left) / scale;
                const y2 = (b.top - boardBox.top) / scale;
                const mid = (y1 + y2) / 2;
                const active = impactOn
                    ? hitIds.has(edge.from) && hitIds.has(edge.to)
                    : Boolean(selectedId && (edge.from === selectedId || edge.to === selectedId));
                next.push({
                    id: edge.id,
                    d: `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}`,
                    active
                });
            }
            setArrows(next);
        };

        draw();
        const observer = new ResizeObserver(draw);
        observer.observe(board);
        return () => observer.disconnect();
    }, [map, scale, pan, selectedId, openLayers, impact]);

    function fit(): void {
        const frame = frameRef.current;
        const board = boardRef.current;
        if (!frame || !board) {
            return;
        }
        const next = Math.min(1, (frame.clientWidth - 48) / Math.max(board.scrollWidth, 1));
        setScale(Number(Math.max(0.35, next).toFixed(2)));
        setPan({ x: 24, y: 16 });
    }

    function onWheel(event: WheelEvent<HTMLDivElement>): void {
        event.preventDefault();
        event.stopPropagation();
        const direction = event.deltaY > 0 ? -0.08 : 0.08;
        setScale((value) => Math.min(1.8, Math.max(0.35, Number((value + direction).toFixed(2)))));
    }

    function isMapControl(target: EventTarget | null): boolean {
        return Boolean(
            target instanceof HTMLElement &&
                target.closest("button, a, input, textarea, label, [data-box]")
        );
    }

    function onPointerDown(event: PointerEvent<HTMLDivElement>): void {
        if (event.button !== 0) {
            return;
        }
        if (isMapControl(event.target)) {
            return;
        }
        panning.current = false;
        drag.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
        event.currentTarget.setPointerCapture(event.pointerId);
    }

    function onPointerMove(event: PointerEvent<HTMLDivElement>): void {
        if (!drag.current) {
            return;
        }
        const dx = event.clientX - drag.current.x;
        const dy = event.clientY - drag.current.y;
        if (!panning.current && dx * dx + dy * dy < 36) {
            return;
        }
        panning.current = true;
        setPan({
            x: drag.current.panX + dx,
            y: drag.current.panY + dy
        });
    }

    function onPointerUp(event: PointerEvent<HTMLDivElement>): void {
        const moved = panning.current;
        skipSelect.current = moved;
        drag.current = null;
        panning.current = false;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
        }
        if (!moved && !isMapControl(event.target)) {
            setSelectedId(null);
        }
    }

    function selectBox(id: string): void {
        if (skipSelect.current || panning.current || drag.current) {
            skipSelect.current = false;
            return;
        }
        setSelectedId(id);
    }

    const layers = map.layers.map((layer) => ({
        ...layer,
        boxes: [...layer.boxes, ...suggestedBoxes.filter((box) => box.layer === layer.id)]
    }));
    for (const box of suggestedBoxes) {
        if (!layers.some((layer) => layer.id === box.layer)) {
            layers.push({ id: box.layer, title: box.layer, boxes: [box] });
        }
    }

    return (
        <div className="relative flex h-full min-h-0 flex-col">
            <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
                <button type="button" className="btn-liquid rounded-lg px-3 py-1.5 text-sm" onClick={fit}>
                    Fit
                </button>
                <p className="text-sm text-black">Drag to pan. Use the touchpad or mouse wheel to zoom.</p>
                {incomplete && <p className="text-sm text-black">Map may be incomplete here.</p>}
            </div>

            <div
                ref={frameRef}
                className="relative min-h-0 flex-1 cursor-grab overflow-hidden touch-none"
                onWheel={onWheel}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onLostPointerCapture={() => {
                    drag.current = null;
                    panning.current = false;
                }}
            >
                <div
                    ref={boardRef}
                    className="absolute left-0 top-0 origin-top-left"
                    style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})` }}
                >
                    <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
                        {arrows.map((arrow) => (
                            <path
                                key={arrow.id}
                                d={arrow.d}
                                fill="none"
                                stroke={arrow.active ? "#b91c1c" : "#94a3b8"}
                                strokeWidth={arrow.active ? 2 : 1.25}
                                className={arrow.active ? "impact-arrow" : undefined}
                                markerEnd="url(#concept-arrow)"
                            />
                        ))}
                        <defs>
                            <marker id="concept-arrow" markerWidth="8" markerHeight="8" refX="6" refY="4" orient="auto">
                                <path d="M0,0 L8,4 L0,8 z" fill="#b91c1c" />
                            </marker>
                        </defs>
                    </svg>

                    <div className="relative z-10 flex flex-col gap-16 px-4 py-2">
                        {layers.map((layer) => {
                            const view = visibleBoxes(layer.boxes, Boolean(openLayers[layer.id]));
                            return (
                                <section key={layer.id} className="min-w-[42rem]">
                                    <h3 className="mb-4 text-sm font-semibold text-black">{layer.title}</h3>
                                    <div className="flex flex-wrap gap-5">
                                        {view.boxes.map((box) => {
                                            const isNew = box.kind === "new (suggested)";
                                            const isHit = affected(box);
                                            const faded = impactOn
                                                ? !isHit && !isNew
                                                : Boolean(connected && !connected.has(box.id));
                                            return (
                                                <MapCard
                                                    key={box.id}
                                                    box={box}
                                                    selected={selectedId === box.id}
                                                    faded={faded}
                                                    hit={isHit}
                                                    suggested={isNew}
                                                    onSelect={() => selectBox(box.id)}
                                                />
                                            );
                                        })}
                                        {view.group && (
                                            <button
                                                type="button"
                                                data-box={view.group.id}
                                                className="relative z-10 min-h-[4.5rem] rounded-xl border border-slate-300 bg-white px-4 py-3 text-left text-sm text-black"
                                                onPointerDown={(event) => event.stopPropagation()}
                                                onClick={() => setOpenLayers((current) => ({ ...current, [layer.id]: true }))}
                                            >
                                                {view.group.label}
                                            </button>
                                        )}
                                        {openLayers[layer.id] && layer.boxes.length > 8 && (
                                            <button
                                                type="button"
                                                className="relative z-10 min-h-[2.75rem] rounded-xl border border-slate-300 px-4 py-3 text-sm text-black"
                                                onPointerDown={(event) => event.stopPropagation()}
                                                onClick={() => setOpenLayers((current) => ({ ...current, [layer.id]: false }))}
                                            >
                                                Show fewer
                                            </button>
                                        )}
                                    </div>
                                </section>
                            );
                        })}
                    </div>
                </div>
            </div>

            {selected && (
                <aside className="pointer-events-auto absolute bottom-3 left-3 z-30 max-h-44 w-[min(28rem,calc(100%-1.5rem))] overflow-y-auto rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-black shadow-lg">
                    <div className="mb-2 flex items-start justify-between gap-3">
                        <p className="font-semibold">{selected.label}</p>
                        <button
                            type="button"
                            className="btn-liquid shrink-0 rounded-lg px-2 py-1 text-xs"
                            onClick={() => setSelectedId(null)}
                        >
                            Close
                        </button>
                    </div>
                    <p>{selected.file}:{selected.startLine}-{selected.endLine}</p>
                    {impact?.reasons[selected.id] && <p>Why: {impact.reasons[selected.id]}</p>}
                    {selected.kind === "new (suggested)" && <p>Why: new (suggested)</p>}
                    {details && <p>Uses: {details.uses.join(", ") || "none traced"}</p>}
                    {details && <p>Used by: {details.usedBy.join(", ") || "none traced"}</p>}
                </aside>
            )}
        </div>
    );
}

function MapCard({
    box,
    selected,
    faded,
    hit,
    suggested,
    onSelect
}: {
    box: MapBox;
    selected: boolean;
    faded: boolean;
    hit: boolean;
    suggested: boolean;
    onSelect: () => void;
}) {
    return (
        <button
            type="button"
            data-box={box.id}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
                event.stopPropagation();
                onSelect();
            }}
            className={
                "relative z-10 min-h-[4.5rem] min-w-[11rem] shrink-0 rounded-xl border px-4 py-3 text-left text-black " +
                (suggested
                    ? "border-dashed border-green-700 bg-green-50 "
                    : hit
                      ? "border-red-300 bg-red-50 shadow-[0_0_16px_rgba(185,28,28,0.35)] "
                      : "border-slate-300 bg-white shadow-sm ") +
                (selected ? "ring-2 ring-teal-800/30 " : "") +
                (faded ? "opacity-30" : "opacity-100")
            }
        >
            <span className="block text-[11px] uppercase tracking-wide">{box.kind}</span>
            <span className="block text-sm font-medium">{box.label}</span>
        </button>
    );
}

function cssEscape(value: string): string {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
        return CSS.escape(value);
    }
    return value.replace(/"/g, '\\"');
}
