import { useCallback, useEffect, useState } from "react";

import { fetchAnalysisReport, type AnalysisReport } from "../api";

interface Props {
    repository: string;
    repositoryName?: string;
}

type Tone = "good" | "risk" | "improve" | "note";

const TONE: Record<Tone, string> = {
    good: "border-green-500 bg-green-50 shadow-[0_8px_24px_rgba(22,163,74,0.18)]",
    risk: "border-red-500 bg-red-50 shadow-[0_8px_24px_rgba(220,38,38,0.2)]",
    improve: "border-yellow-500 bg-yellow-50 shadow-[0_8px_24px_rgba(202,138,4,0.2)]",
    note: "border-slate-300 bg-white shadow-sm"
};

function ExpandCard({
    title,
    detail,
    tone,
    badge
}: {
    title: string;
    detail: string;
    tone: Tone;
    badge?: string;
}) {
    const [open, setOpen] = useState(false);

    return (
        <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className={`w-full rounded-2xl border-2 px-4 py-3 text-left text-black transition-transform duration-200 hover:-translate-y-0.5 ${TONE[tone]}`}
        >
            <span className="flex items-center gap-2">
                <span className="text-sm font-semibold">{title}</span>
                {badge && <span className="ml-auto text-xs uppercase">{badge}</span>}
            </span>
            {open && <span className="mt-2 block text-sm leading-relaxed">{detail}</span>}
        </button>
    );
}

export default function AnalysisReportView({ repository, repositoryName }: Props) {
    const [report, setReport] = useState<AnalysisReport | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    const load = useCallback(async () => {
        setBusy(true);
        setError("");
        setReport(null);
        try {
            setReport(await fetchAnalysisReport(repository));
        } catch (cause) {
            setError((cause as Error).message);
        } finally {
            setBusy(false);
        }
    }, [repository]);

    useEffect(() => {
        void load();
    }, [load]);

    return (
        <div className="h-full overflow-y-auto px-8 py-6">
            <div className="mx-auto flex max-w-4xl flex-col gap-6">
                <header className="flex flex-wrap items-baseline gap-2">
                    <h1 className="text-base font-semibold text-black">Analysis Report</h1>
                    <span className="text-xs text-black">{repositoryName ?? repository}</span>
                    <button
                        className="btn-liquid ml-auto rounded-full px-3 py-1 text-xs"
                        disabled={busy}
                        onClick={() => void load()}
                    >
                        {busy ? "Analysing…" : "Regenerate"}
                    </button>
                </header>

                {busy && (
                    <p className="text-sm text-black" role="status">
                        Analysing the repository graph…
                    </p>
                )}

                {!busy && error !== "" && (
                    <div className="rounded-xl border-2 border-red-500 bg-red-50 px-3 py-2 text-sm text-black" role="alert">
                        {error}
                    </div>
                )}

                {!busy && report && (
                    <div className="flex flex-col gap-6">
                        <p className="text-sm text-black">{report.summary}</p>

                        <div className="grid gap-4 sm:grid-cols-2">
                            <ScoreCard title="Scalability" score={report.scalability.score} verdict={report.scalability.verdict} />
                            <ScoreCard title="Sustainability" score={report.sustainability.score} verdict={report.sustainability.verdict} />
                        </div>

                        <section className="flex flex-col gap-3">
                            <h2 className="text-sm font-semibold text-black">Architectural strengths</h2>
                            {(report.strengths ?? []).map((item) => (
                                <ExpandCard key={item} title={item} detail={item} tone="good" />
                            ))}
                            {report.scalability.factors.filter((factor) => factor.severity === "low").map((factor) => (
                                <ExpandCard key={factor.title} title={factor.title} detail={factor.detail} tone="good" badge={factor.severity} />
                            ))}
                        </section>

                        <section className="flex flex-col gap-3">
                            <h2 className="text-sm font-semibold text-black">Risks & weaknesses</h2>
                            {(report.risks ?? []).map((factor) => (
                                <ExpandCard key={factor.title} title={factor.title} detail={factor.detail} tone="risk" badge={factor.severity} />
                            ))}
                            {[...report.scalability.factors, ...report.sustainability.factors]
                                .filter((factor) => factor.severity !== "low")
                                .map((factor) => (
                                    <ExpandCard key={factor.title} title={factor.title} detail={factor.detail} tone="risk" badge={factor.severity} />
                                ))}
                        </section>

                        <section className="flex flex-col gap-3">
                            <h2 className="text-sm font-semibold text-black">Improvements</h2>
                            {(report.recommendations ?? []).map((item) => (
                                <ExpandCard key={item} title={item} detail={item} tone="improve" />
                            ))}
                        </section>

                        <section className="flex flex-col gap-3">
                            <h2 className="text-sm font-semibold text-black">Assessment limitations & uncertainties</h2>
                            {(report.limitations ?? []).map((item) => (
                                <ExpandCard key={item} title={item} detail={item} tone="note" />
                            ))}
                        </section>

                        <p className="text-xs text-black">
                            Generated {report.generatedAt} by {report.model}
                        </p>
                    </div>
                )}
            </div>
        </div>
    );
}

function ScoreCard({ title, score, verdict }: { title: string; score: number; verdict: string }) {
    return (
        <article className="rounded-2xl border border-slate-200 bg-white p-4 text-black shadow-sm">
            <h2 className="text-sm font-semibold">{title}</h2>
            <p className="mt-1 text-2xl font-semibold">
                {score.toFixed(1)}
                <span className="text-sm">/10</span>
            </p>
            {verdict !== "" && <p className="text-sm">{verdict}</p>}
        </article>
    );
}
