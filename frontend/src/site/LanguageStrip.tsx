const LANGUAGES = [
    { name: "HTML", note: "Pages" },
    { name: "JavaScript", note: "Behaviour" },
    { name: "TypeScript", note: "Typed source" },
    { name: "SQL", note: "Data" }
];

function Track() {
    const items = [...LANGUAGES, ...LANGUAGES, ...LANGUAGES];
    return (
        <div className="language-track flex w-max items-center gap-4">
            {items.map((language, index) => (
                <div key={`${language.name}-${index}`} className="flex items-center gap-4">
                    <article className="flex h-28 w-44 shrink-0 flex-col items-center justify-center rounded-2xl border border-slate-200 bg-white shadow-[0_10px_30px_rgba(15,23,42,0.06)]">
                        <p className="text-lg font-semibold text-black">{language.name}</p>
                        <p className="mt-1 text-sm text-black">{language.note}</p>
                    </article>
                    <svg className="h-6 w-10 shrink-0" viewBox="0 0 40 24" aria-hidden="true">
                        <path
                            d="M2 12 H30"
                            fill="none"
                            stroke="#115e59"
                            strokeWidth="2"
                            className="language-arrow"
                        />
                        <path d="M28 6 L38 12 L28 18" fill="none" stroke="#115e59" strokeWidth="2" />
                    </svg>
                </div>
            ))}
        </div>
    );
}

export default function LanguageStrip() {
    return (
        <div className="language-fade relative mx-auto w-full max-w-[1800px] overflow-hidden py-4">
            <Track />
        </div>
    );
}
