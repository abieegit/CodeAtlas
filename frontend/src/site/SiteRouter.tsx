import { useEffect } from "react";

import App from "../App";
import AuthGate from "../auth/AuthGate";
import { useAuth } from "../auth/AuthContext";
import AuthScreen from "../components/AuthScreen";
import { navigate, useRoute } from "../router";

import SiteLayout from "./SiteLayout";
import PlanSelectionPage from "./PlanSelectionPage";
import AboutPage from "./pages/AboutPage";
import DocsPage from "./pages/DocsPage";
import FeaturesPage from "./pages/FeaturesPage";
import HomePage from "./pages/HomePage";
import PricingPage from "./pages/PricingPage";

const PUBLIC_PAGES = {
    home: HomePage,
    features: FeaturesPage,
    pricing: PricingPage,
    docs: DocsPage,
    about: AboutPage
} as const;

/**
 * Build 9.1.2 — the application entry point.
 *
 * Before this build, main.tsx mounted AuthGate above everything, so a visitor
 * could not see any public page. The gate now wraps only the dashboard route,
 * which keeps its behaviour identical while letting the marketing pages exist.
 *
 * Route rules:
 *   - loading        → the existing "restoring your session" state
 *   - password reset → the existing AuthScreen recovery mode
 *   - /login /signup → the login and signup screens, with a way back home
 *   - /app           → AuthGate > App; signed-out visitors go to /login
 *   - /choose-plan   → requires a session; otherwise the login screen
 *   - public pages   → always render inside SiteLayout
 */
export default function SiteRouter() {

    const route = useRoute();
    const { session, loading, recovery } = useAuth();

    /*
     * Any route change starts at the top of the new page. The dashboard keeps
     * its own layout, so it is excluded.
     */
    useEffect(() => {
        if (route.id !== "app" && typeof window !== "undefined") {
            window.scrollTo(0, 0);
        }
    }, [route.id]);

    useEffect(() => {
        if (loading || recovery) {
            return;
        }
        if (!session && route.id === "app") {
            navigate("/login", { replace: true });
        }
        if (session && (route.id === "login" || route.id === "signup")) {
            const next = window.sessionStorage.getItem("codeatlas.afterLogin");
            window.sessionStorage.removeItem("codeatlas.afterLogin");
            navigate(next === "/app" ? "/app" : "/pricing", { replace: true });
        }
    }, [loading, recovery, session, route.id]);

    if (loading) {
        return (
            <div
                className="flex h-full items-center justify-center bg-black text-sm text-neutral-400"
                role="status"
            >
                Restoring your session…
            </div>
        );
    }

    if (recovery) {
        return <AuthScreen recovery />;
    }

    if (route.id === "login" || route.id === "signup") {
        return (
            <SiteLayout route={route}>
                <AuthScreen initialMode={route.id === "signup" ? "signup" : "login"} />
            </SiteLayout>
        );
    }

    if (route.id === "app") {
        return (
            <AuthGate>
                <App />
            </AuthGate>
        );
    }

    if (route.id === "choose-plan") {
        return (
            <SiteLayout route={route}>
                {session ? <PlanSelectionPage /> : <AuthScreen />}
            </SiteLayout>
        );
    }

    const Page = PUBLIC_PAGES[route.id as keyof typeof PUBLIC_PAGES];

    return (
        <SiteLayout route={route}>
            {Page ? <Page /> : <HomePage />}
        </SiteLayout>
    );
}
