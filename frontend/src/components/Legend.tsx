import { TYPE_COLORS } from "../nodeStyles";

const ORDER = [
    "Repository",
    "Directory",
    "File",
    "Class",
    "Function",
    "Method"
];

export default function Legend() {
    return (
        <div className="flex flex-wrap gap-2.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1">
            {ORDER.map((type) => (
                <div
                    key={type}
                    className="flex items-center gap-1.5 text-[11px] text-slate-300"
                >
                    <span
                        className="inline-block h-2.5 w-2.5 rounded-full shadow-[0_0_8px_currentColor]"
                        style={{ background: TYPE_COLORS[type] }}
                    />
                    {type}
                </div>
            ))}
        </div>
    );
}
