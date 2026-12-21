import { Link } from "../../router";
import LanguageStrip from "../LanguageStrip";

const CAPABILITIES = [
    { title: "Graph", body: "See files, calls, and imports in one map." },
    { title: "Report", body: "Scores, risks, and what to fix next." },
    { title: "Coremation", body: "Follow a user journey through the code." },
    { title: "Change impact", body: "Ask what a change would touch." }
];

export default function HomePage() {
    return (
        <div className="flex flex-col">
            <section className="mx-auto grid min-h-screen w-[80%] items-center gap-10 overflow-visible px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,0.72fr)_minmax(0,1.28fr)] lg:gap-8">
                <div className="animate-fade-slide-up flex flex-col gap-5">
                    <p className="text-sm font-semibold uppercase tracking-[0.18em] text-black">
                        CodeAtlas
                    </p>
                    <h1 className="max-w-3xl text-4xl font-semibold leading-tight text-black sm:text-5xl">
                        Read the system, not the file tree.
                    </h1>
                    <p className="max-w-xl text-base leading-relaxed text-black">
                        Upload a ZIP. Get the graph, the report, and the journeys.
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                        <Link to="/signup" className="btn-liquid-primary rounded-full px-6 py-3 text-sm font-medium">
                            Get started
                        </Link>
                        <Link to="/features" className="btn-liquid rounded-full px-6 py-3 text-sm font-medium">
                            See features
                        </Link>
                    </div>
                </div>

                <div className="hero-video-frame relative w-full justify-self-end lg:translate-x-4">
                    <div className="hero-video">
                        <video
                            className="hero-video-media"
                            src="/home-hero.mp4"
                            autoPlay
                            muted
                            loop
                            playsInline
                            preload="metadata"
                            aria-hidden="true"
                        />
                    </div>
                </div>
            </section>

            <div className="mx-auto flex w-[80%] flex-col gap-16 px-4 pb-14 sm:px-6 sm:pb-20">
                <section className="flex flex-col gap-4">
                    <h2 className="text-2xl font-semibold text-black">CodeAtlas understands</h2>
                    <p className="text-sm text-black">HTML, JavaScript, TypeScript, and SQL.</p>
                    <LanguageStrip />
                </section>

                <section className="grid gap-4 sm:grid-cols-2">
                    {CAPABILITIES.map((item) => (
                        <article key={item.title} className="glass-card rounded-2xl p-6 transition-transform duration-200 hover:-translate-y-1">
                            <h3 className="text-lg font-semibold text-black">{item.title}</h3>
                            <p className="mt-2 text-sm text-black">{item.body}</p>
                        </article>
                    ))}
                </section>

                <section className="glass-panel flex flex-col items-start gap-4 rounded-2xl p-8 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h2 className="text-xl font-semibold text-black">Start free</h2>
                        <p className="mt-1 text-sm text-black">Three repositories a month. No card.</p>
                    </div>
                    <Link to="/pricing" className="btn-liquid rounded-full px-5 py-2.5 text-sm font-medium">
                        Compare plans
                    </Link>
                </section>
            </div>
        </div>
    );
}
