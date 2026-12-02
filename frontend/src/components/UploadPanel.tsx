import { useRef, useState } from "react";

interface Props {
    busy: boolean;
    onAnalyze: (file: File) => void;
}

export default function UploadPanel({ busy, onAnalyze }: Props) {

    const inputRef = useRef<HTMLInputElement | null>(null);
    const [fileName, setFileName] = useState("");

    return (
        <div className="glass-card flex flex-col gap-3 rounded-2xl p-4">
            <label className="text-xs font-semibold uppercase tracking-wider text-indigo-300">
                Repository ZIP
            </label>

            <input
                ref={inputRef}
                type="file"
                accept=".zip"
                className="block w-full cursor-pointer text-xs text-slate-300 file:mr-2.5 file:cursor-pointer file:rounded-lg file:border file:border-indigo-400/30 file:bg-indigo-500/15 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-indigo-200 hover:file:bg-indigo-500/25"
                onChange={(event) =>
                    setFileName(event.target.files?.[0]?.name ?? "")
                }
            />

            <p className="text-[11px] text-slate-400">
                ZIP archives only (not .rar / .7z).
            </p>

            <button
                className="btn-liquid-primary w-full rounded-xl px-3 py-2 text-xs font-medium"
                disabled={busy || !fileName}
                onClick={() => {
                    const file = inputRef.current?.files?.[0];
                    if (file) {
                        onAnalyze(file);
                    }
                }}
            >
                {busy ? "Working..." : "Analyze repository"}
            </button>
        </div>
    );
}
