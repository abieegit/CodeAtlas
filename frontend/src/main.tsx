import React from "react";
import ReactDOM from "react-dom/client";

import { AuthProvider } from "./auth/AuthContext";
import SiteRouter from "./site/SiteRouter";
import "./index.css";

/*
 * Build 9.1.2: AuthGate moved inside SiteRouter so the public pages can render
 * without a session. The dashboard route is still gated exactly as before.
 */
ReactDOM.createRoot(
    document.getElementById("root") as HTMLElement
).render(
    <React.StrictMode>
        <AuthProvider>
            <SiteRouter />
        </AuthProvider>
    </React.StrictMode>
);
