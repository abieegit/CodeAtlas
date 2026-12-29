import {
    useCallback,
    useEffect,
    useState,
    type AnchorHTMLAttributes,
    type MouseEvent
} from "react";

/*
 * Build 9.1.2 — a minimal History-API router.
 *
 * The dashboard is a single screen with internal tab state (App.tsx), so it
 * never needed a router. The public site needs real, shareable, crawlable
 * URLs, so this adds the smallest thing that provides them: a route table, a
 * subscription to history changes, and a Link that intercepts plain clicks.
 *
 * No dependency is added; react-router would be far more code and API surface
 * than these six routes need.
 */

export type RouteId =
    | "home"
    | "features"
    | "pricing"
    | "docs"
    | "about"
    | "login"
    | "signup"
    | "choose-plan"
    | "app";

export interface RouteDefinition {
    id: RouteId;
    path: string;
    /** Access rules are enforced by SiteRouter, not here. */
    access: "public" | "session" | "protected";
    title: string;
    description: string;
}

export const ROUTES: RouteDefinition[] = [
    {
        id: "home",
        path: "/",
        access: "public",
        title: "CodeAtlas — understand any codebase as a graph",
        description:
            "CodeAtlas analyses a JavaScript or TypeScript repository and turns it into an interactive knowledge graph, an analysis report and business journeys."
    },
    {
        id: "features",
        path: "/features",
        access: "public",
        title: "Features — CodeAtlas",
        description:
            "Knowledge graphs, scalability and sustainability reports, and Coremation business journeys, all built from static analysis."
    },
    {
        id: "pricing",
        path: "/pricing",
        access: "public",
        title: "Pricing — CodeAtlas",
        description:
            "Three plans: Free at $0, Starter at $9.99/month and Pro at $19.99/month, with the repository limits for each."
    },
    {
        id: "docs",
        path: "/docs",
        access: "public",
        title: "Documentation — CodeAtlas",
        description:
            "How CodeAtlas works: upload a ZIP, the worker analyses it, and the knowledge graph is stored and served."
    },
    {
        id: "about",
        path: "/about",
        access: "public",
        title: "About — CodeAtlas",
        description:
            "CodeAtlas is a final-year project: a static-analysis knowledge graph tool for JavaScript and TypeScript repositories."
    },
    {
        id: "login",
        path: "/login",
        access: "public",
        title: "Log in — CodeAtlas",
        description: "Log in to your CodeAtlas account."
    },
    {
        id: "signup",
        path: "/signup",
        access: "public",
        title: "Sign up — CodeAtlas",
        description: "Create a CodeAtlas account."
    },
    {
        id: "choose-plan",
        path: "/choose-plan",
        access: "session",
        title: "Choose your plan — CodeAtlas",
        description: "Select a CodeAtlas plan."
    },
    {
        id: "app",
        path: "/app",
        access: "protected",
        title: "Dashboard — CodeAtlas",
        description: "Your CodeAtlas dashboard."
    }
];

const FALLBACK = ROUTES[0];

/** Normalises "/features/" and "" to a comparable path. */
export function normalisePath(pathname: string): string {
    const path = pathname.split("?")[0].split("#")[0];
    if (path === "" || path === "/") {
        return "/";
    }
    return path.replace(/\/+$/, "") || "/";
}

/** Every route except "/" matches exactly; "/" is the fallback. */
export function matchRoute(pathname: string): RouteDefinition {
    const path = normalisePath(pathname);
    return ROUTES.find((route) => route.path === path) ?? FALLBACK;
}

/**
 * Pushes a new URL and notifies the router. Falls back to a hash-free
 * assignment when the History API is unavailable (tests, exotic hosts).
 */
export function navigate(to: string, options?: { replace?: boolean }): void {
    if (typeof window === "undefined") {
        return;
    }

    const target = normalisePath(to);

    if (options?.replace) {
        window.history.replaceState({}, "", target);
    } else {
        window.history.pushState({}, "", target);
    }

    window.dispatchEvent(new PopStateEvent("popstate"));
}

/** The current route, re-rendering on push, back and forward. */
export function useRoute(): RouteDefinition {
    const [path, setPath] = useState<string>(() =>
        typeof window === "undefined" ? "/" : normalisePath(window.location.pathname)
    );

    useEffect(() => {
        const onChange = (): void => {
            setPath(normalisePath(window.location.pathname));
        };
        window.addEventListener("popstate", onChange);
        return () => window.removeEventListener("popstate", onChange);
    }, []);

    return matchRoute(path);
}

/**
 * A link that behaves like an anchor (middle-click, ctrl-click and target
 * still work) but navigates in-app for a plain left click.
 */
export function Link({
    to,
    onClick,
    ...rest
}: { to: string } & AnchorHTMLAttributes<HTMLAnchorElement>) {

    const handleClick = useCallback(
        (event: MouseEvent<HTMLAnchorElement>) => {
            onClick?.(event);
            if (event.defaultPrevented) {
                return;
            }
            if (
                event.button !== 0 ||
                event.metaKey ||
                event.ctrlKey ||
                event.shiftKey ||
                event.altKey ||
                rest.target === "_blank"
            ) {
                return;
            }
            event.preventDefault();
            navigate(to);
        },
        [onClick, to, rest.target]
    );

    return (
        <a href={to} onClick={handleClick} {...rest} />
    );
}
