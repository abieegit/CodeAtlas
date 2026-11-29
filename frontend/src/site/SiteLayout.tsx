import { useEffect, type ReactNode } from "react";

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

    usePageMeta(route);

    return (
        <div className="flex min-h-full flex-col bg-black text-white">

            <header className="sticky top-0 z-10 border-b border-neutral-800 bg-black/95 backdrop-blur">
                <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">

                    <Link
                        to="/"
                        className="text-base font-semibold tracking-tight text-white"
                    >
                        CodeAtlas
                    </Link>

                    <nav
                        aria-label="Main"
                        className="order-3 flex w-full flex-wrap items-center gap-4 text-sm sm:order-none sm:w-auto"
                    >
                        {NAV.map((item) => (
                            <Link
                                key={item.to}
                                to={item.to}
                                aria-current={route.path === item.to ? "page" : undefined}
                                className={
                                    "transition-colors " +
                                    (route.path === item.to
                                        ? "text-white"
                                        : "text-neutral-400 hover:text-white")
                                }
                            >
                                {item.label}
                            </Link>
                        ))}
                    </nav>

                    <div className="flex items-center gap-2">
                        {session ? (
                            <Link
                                to="/app"
                                className="rounded bg-white px-3 py-2 text-sm font-medium text-black"
                            >
                                Open dashboard
                            </Link>
                        ) : (
                            <>
                                <Link
                                    to="/app"
                                    className="px-2 py-2 text-sm text-neutral-300 hover:text-white"
                                >
                                    Log in
                                </Link>
                                <Link
                                    to="/app"
                                    className="rounded bg-white px-3 py-2 text-sm font-medium text-black"
                                >
                                    Get started
                                </Link>
                            </>
                        )}
                    </div>
                </div>
            </header>

            <main className="flex-1">{children}</main>

            <footer className="border-t border-neutral-800">
                <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-neutral-500">
                        CodeAtlas — static-analysis knowledge graphs for
                        JavaScript and TypeScript.
                    </p>
                    <nav aria-label="Footer" className="flex flex-wrap gap-4 text-xs text-neutral-500">
                        {NAV.map((item) => (
                            <Link
                                key={item.to}
                                to={item.to}
                                className="hover:text-white"
                            >
                                {item.label}
                            </Link>
                        ))}
                        <Link to="/app" className="hover:text-white">
                            Dashboard
                        </Link>
                    </nav>
                </div>
            </footer>
        </div>
    );
}
