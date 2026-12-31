import { useEffect, useState } from "react";

import {
    checkImpact,
    exportImpact,
    fetchFlow,
    listFlows,
    loadImpact,
    understandImpact
} from "../api";
import type { FlowStepLike } from "../conceptMap";
import type { GraphData } from "../types";
import ConceptMap, { type ImpactView } from "./ConceptMap";

interface Props {
    graph: GraphData;
    repositoryId: string;
}

interface StartPoint {
    id: string;
    label: string;
}

export default function ChangeImpactView({ graph, repositoryId }: Props) {
    const [steps, setSteps] = useState<FlowStepLike[]>([]);
    const [incomplete, setIncomplete] = useState(false);
    const [requirement, setRequirement] = useState("");
    const [understood, setUnderstood] = useState<string[]>([]);
    const [starts, setStarts] = useState<StartPoint[]>([]);
    const [impact, setImpact] = useState<ImpactView | null>(null);
    const [verdict, setVerdict] = useState<{ level: string; sentences: string[]; estimate: string; formula: string } | null>(null);
    const [flows, setFlows] = useState<string[]>([]);
    const [chatOpen, setChatOpen] = useState(true);
    const [busy, setBusy] = useState("");
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;

        async function load(): Promise<void> {
            try {
                const listed = await listFlows(repositoryId);
                const details = await Promise.all(listed.flows.map((flow) => fetchFlow(repositoryId, flow.id)));
                const saved = await loadImpact(repositoryId);
                if (cancelled) {
                    return;
                }
                const next: FlowStepLike[] = [];
                for (const detail of details) {
                    const flowSteps = Array.isArray(detail.steps) ? detail.steps : [];
                    for (const step of flowSteps) {
                        if (step && typeof step === "object") {
                            next.push(step as FlowStepLike);
                        }
                    }
                }
                setSteps(next);
                setIncomplete(Boolean(listed.unsupportedReason) || listed.flows.length === 0);
                if (saved?.payload && typeof saved.payload === "object") {
                    applySaved(saved.payload as Record<string, unknown>, saved.requirement ?? "");
                }
            } catch {
                if (!cancelled) {
                    setSteps([]);
                    setIncomplete(true);
                }
            }
        }

        void load();
        return () => {
            cancelled = true;
        };
    }, [repositoryId]);

    function applySaved(payload: Record<string, unknown>, savedRequirement: string): void {
        if (savedRequirement) {
            setRequirement(savedRequirement);
        }
        if (Array.isArray(payload.understood)) {
            setUnderstood(payload.understood.filter((item): item is string => typeof item === "string"));
        }
        if (Array.isArray(payload.hits)) {
            const hits = payload.hits as Array<{ id: string; reason: string }>;
            setImpact({
                hitIds: hits.map((hit) => hit.id),
                reasons: Object.fromEntries(hits.map((hit) => [hit.id, hit.reason])),
                suggested: Array.isArray(payload.newFiles) ? payload.newFiles as ImpactView["suggested"] : []
            });
        }
        if (payload.verdict && typeof payload.verdict === "object") {
            setVerdict(payload.verdict as { level: string; sentences: string[]; estimate: string; formula: string });
        }
        if (Array.isArray(payload.flows)) {
            setFlows(payload.flows.filter((item): item is string => typeof item === "string"));
        }
    }

    async function onUnderstand(): Promise<void> {
        setBusy("Reading the requirement…");
        setError("");
        try {
            const result = await understandImpact(repositoryId, requirement);
            setUnderstood(result.understood ?? []);
            setStarts((result.candidates ?? []).map((item) => ({ id: item.id, label: item.label })));
            setImpact(null);
            setVerdict(null);
        } catch (cause) {
            setError((cause as Error).message);
        } finally {
            setBusy("");
        }
    }

    async function onCheck(): Promise<void> {
        setBusy("Checking impact…");
        setError("");
        try {
            const result = await checkImpact(repositoryId, requirement, starts.map((item) => item.id));
            setImpact({
                hitIds: result.hits.map((hit) => hit.id),
                reasons: Object.fromEntries(result.hits.map((hit) => [hit.id, hit.reason])),
                suggested: result.newFiles ?? []
            });
            setVerdict(result.verdict);
            setFlows(result.flows ?? []);
            setIncomplete(Boolean(result.incomplete));
        } catch (cause) {
            setError((cause as Error).message);
        } finally {
            setBusy("");
        }
    }

    async function onExport(): Promise<void> {
        setBusy("Writing the Markdown…");
        setError("");
        try {
            const markdown = await exportImpact(repositoryId);
            const blob = new Blob([markdown], { type: "text/markdown" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "change-impact.md";
            link.click();
            URL.revokeObjectURL(url);
        } catch (cause) {
            setError((cause as Error).message);
        } finally {
            setBusy("");
        }
    }

    return (
        <div className="absolute inset-0 flex">
            <div className="min-w-0 flex-1">
                <ConceptMap graph={graph} steps={steps} incomplete={incomplete} impact={impact} />
            </div>

            {!chatOpen && (
                <button
                    type="button"
                    className="btn-liquid absolute bottom-4 right-4 z-20 rounded-full px-4 py-2 text-sm"
                    onClick={() => setChatOpen(true)}
                >
                    Open chat
                </button>
            )}

            {chatOpen && (
                <aside className="z-20 flex h-full w-full max-w-sm shrink-0 flex-col border-l border-slate-200 bg-white text-black max-md:absolute max-md:inset-y-0 max-md:right-0">
                    <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3">
                        <h2 className="text-sm font-semibold">Change Impact</h2>
                        <button type="button" className="btn-liquid rounded-lg px-3 py-1.5 text-sm" onClick={() => setChatOpen(false)}>
                            Collapse
                        </button>
                    </div>
                    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
                        <label className="text-sm font-medium" htmlFor="impact-requirement">
                            What do you want to add or change?
                        </label>
                        <textarea
                            id="impact-requirement"
                            className="input-liquid min-h-[7rem] shrink-0 rounded-xl px-3 py-2 text-sm"
                            value={requirement}
                            onChange={(event) => setRequirement(event.target.value)}
                        />
                        <button type="button" className="btn-liquid min-h-11 w-full shrink-0 rounded-xl px-4 py-2.5 text-sm" onClick={() => void onUnderstand()} disabled={busy !== ""}>
                            Understand
                        </button>
                        {understood.length > 0 && (
                            <div>
                                <p className="text-sm font-medium">I think this touches:</p>
                                <ul className="mt-1 list-disc pl-5 text-sm">
                                    {understood.map((item) => <li key={item}>{item}</li>)}
                                </ul>
                            </div>
                        )}
                        {starts.length > 0 && (
                            <div className="flex flex-col gap-1">
                                <p className="text-sm">Correct the starting points:</p>
                                {starts.map((item) => (
                                    <label key={item.id} className="flex items-center gap-2 text-sm">
                                        <input
                                            type="checkbox"
                                            checked
                                            onChange={() => setStarts((current) => current.filter((start) => start.id !== item.id))}
                                        />
                                        {item.label}
                                    </label>
                                ))}
                            </div>
                        )}
                        {verdict && (
                            <div className="text-sm">
                                <p className="font-semibold">{verdict.level}</p>
                                {verdict.sentences.map((sentence) => <p key={sentence}>{sentence}</p>)}
                                <p>{verdict.estimate}</p>
                                <p>{verdict.formula}</p>
                            </div>
                        )}
                        {flows.length > 0 && (
                            <div className="text-sm">
                                <p className="font-semibold">Flows touched</p>
                                {flows.map((flow) => <p key={flow}>{flow}</p>)}
                            </div>
                        )}
                        {busy && <p className="text-sm">{busy}</p>}
                        {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
                    </div>
                    <div className="flex shrink-0 flex-col gap-2 border-t border-slate-200 bg-white p-4">
                        <button
                            type="button"
                            className="btn-liquid-primary min-h-11 w-full rounded-xl px-4 py-2.5 text-sm"
                            onClick={() => void onCheck()}
                            disabled={busy !== "" || starts.length === 0}
                        >
                            Check impact
                        </button>
                        <button
                            type="button"
                            className="btn-liquid min-h-11 w-full rounded-xl px-4 py-2.5 text-sm"
                            onClick={() => void onExport()}
                            disabled={busy !== "" || !verdict}
                        >
                            Export for my coding agent
                        </button>
                    </div>
                </aside>
            )}
        </div>
    );
}
