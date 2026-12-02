import { useEffect, useState, type ReactNode } from "react";

import { useAuth } from "../auth/AuthContext";
import { Link, type RouteDefinition } from "../router";

const NAV = [
    { to: "/", label: "Home" },
    { to: "/features", label: "Features" },
    { to: "/pricing", label: "Pricing" },
    { to: "/docs", label: "Documentation" },
    { to: "/about", label: "About" }
];

/**
 * Sets the document title and meta description for the current route. The
 * static tags in index.html provide SEO for crawlers that do not run
 * JavaScript; this keeps them accurate as the visitor moves between pages.
 */
export function usePageMeta(route: RouteDefinition): void {

    useEffect(() => {

        document.title = route.title;

        const setMeta = (selector: string, attribute: string, value: string): void => {
            let element = document.head.querySelector(selector);
            if (!element) {
                element = document.createElement("meta");
                if (selector.includes("property")) {
                    element.setAttribute("property", attribute);
                } else {
                    element.setAttribute("name", attribute);
                }
                document.head.appendChild(element);
            }
            element.setAttribute("content", value);
        };

        setMeta('meta[name="description"]', "description", route.description);
        setMeta('meta[property="og:title"]', "og:title", route.title);
        setMeta('meta[property="og:description"]', "og:description", route.description);

        /* Canonical is per route, so each page declares its own URL. */
        let canonical = document.head.querySelector('link[rel="canonical"]');
        if (!canonical) {
            canonical = document.createElement("link");
            canonical.setAttribute("rel", "canonical");
            document.head.appendChild(canonical);
        }
        canonical.setAttribute("href", `${window.location.origin}${route.path}`);

    }, [route]);
}

interface Props {
    route: RouteDefinition;
    children: ReactNode;
}

/**
 * The public site shell: header navigation, page area and footer. Authenticated
 * visitors get a direct route into the dashboard instead of being sent to log
 * in again.
 */
export default function SiteLayout({ route, children }: Props) {

    const { session } = useAuth();
    const [mobileOpen, setMobileOpen] = useState(false);

    usePageMeta(route);

    useEffect(() => {
        setMobileOpen(false);
    }, [route.path]);

    return (
        <div className="flex min-h-full flex-col text-slate-100">

            <header className="glass-nav sticky top-0 z-30">
                <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">

                    <Link
                        to="/"
                        className="group flex items-center gap-2.5 text-base font-semibold tracking-tight text-white"
                    >
                        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-indigo-400/30 bg-indigo-500/20 text-xs font-bold text-indigo-300 shadow-[0_0_16px_rgba(99,102,241,0.35)] transition-transform duration-200 group-hover:scale-105">
                            CA
                        </span>
                        <span className="bg-gradient-to-r from-white via-slate-100 to-indigo-200 bg-clip-text text-transparent">
                            CodeAtlas
                        </span>
                    </Link>

                    <nav
                        aria-label="Main"
                        className="hidden items-center gap-1 rounded-full border border-white/10 bg-white/[0.03] px-1.5 py-1 text-sm md:flex"
                    >
                        {NAV.map((item) => {
                            const active = route.path === item.to;
                            return (
                                <Link
                                    key={item.to}
                                    to={item.to}
                                    aria-current={active ? "page" : undefined}
                                    className={
                                        "rounded-full px-3.5 py-1.5 text-xs font-medium transition-all duration-200 " +
                                        (active
                                            ? "bg-indigo-500/25 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] ring-1 ring-indigo-400/40"
                                            : "text-slate-400 hover:bg-white/[0.05] hover:text-white")
                                    }
                                >
                                    {item.label}
                                </Link>
                            );
                        })}
                    </nav>

                    <div className="flex items-center gap-2.5">
                        {session ? (
                            <Link
                                to="/app"
                                className="btn-liquid-primary rounded-full px-4 py-2 text-xs font-medium sm:text-sm"
                            >
                                Open dashboard
                            </Link>
                        ) : (
                            <>
                                <Link
                                    to="/app"
                                    className="btn-liquid hidden rounded-full px-4 py-2 text-xs font-medium sm:inline-flex sm:text-sm"
                                >
                                    Log in
                                </Link>
                                <Link
                                    to="/app"
                                    className="btn-liquid-primary rounded-full px-4 py-2 text-xs font-medium sm:text-sm"
                                >
                                    Get started
                                </Link>
                            </>
                        )}

                        <button
                            type="button"
                            aria-label="Toggle navigation"
                            aria-expanded={mobileOpen}
                            onClick={() => setMobileOpen((prev) => !prev)}
                            className="btn-liquid rounded-lg p-2 md:hidden"
                        >
                            <svg
                                viewBox="0 0 24 24"
                                className="h-4 w-4 stroke-current"
                                fill="none"
                                strokeWidth="2"
                                strokeLinecap="round"
                            >
                                {mobileOpen ? (
                                    <path d="M6 6l12 12M18 6L6 18" />
                                ) : (
                                    <path d="M4 7h16M4 12h16M4 17h16" />
                                )}
                            </svg>
                        </button>
                    </div>
                </div>

                {mobileOpen && (
                    <div className="animate-fade-slide-up border-t border-indigo-400/15 bg-obsidian-950/90 px-4 py-3 backdrop-blur-xl md:hidden">
                        <nav aria-label="Mobile Main" className="flex flex-col gap-1">
                            {NAV.map((item) => {
                                const active = route.path === item.to;
                                return (
                                    <Link
                                        key={item.to}
                                        to={item.to}
                                        aria-current={active ? "page" : undefined}
                                        className={
                                            "rounded-lg px-3 py-2 text-sm font-medium transition-colors " +
                                            (active
                                                ? "bg-indigo-500/20 text-white ring-1 ring-indigo-400/30"
                                                : "text-slate-300 hover:bg-white/[0.05] hover:text-white")
                                        }
                                    >
                                        {item.label}
                                    </Link>
                                );
                            })}
                            {!session && (
                                <Link
                                    to="/app"
                                    className="mt-2 btn-liquid rounded-lg px-3 py-2 text-center text-sm font-medium sm:hidden"
                                >
                                    Log in
                                </Link>
                            )}
                        </nav>
                    </div>
                )}
            </header>

            <main className="flex-1">{children}</main>

            <footer className="border-t border-indigo-500/15 bg-obsidian-950/60 backdrop-blur-md">
                <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <p className="text-xs text-slate-400">
                        CodeAtlas — static-analysis knowledge graphs for
                        JavaScript and TypeScript.
                    </p>
                    <nav aria-label="Footer" className="flex flex-wrap gap-4 text-xs text-slate-400">
                        {NAV.map((item) => (
                            <Link
                                key={item.to}
                                to={item.to}
                                className="transition-colors hover:text-indigo-300"
                            >
                                {item.label}
                            </Link>
                        ))}
                        <Link to="/app" className="transition-colors hover:text-indigo-300">
                            Dashboard
                        </Link>
                    </nav>
                </div>
            </footer>
        </div>
    );
}
