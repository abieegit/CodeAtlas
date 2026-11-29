/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_SUPABASE_URL?: string;
    /** Supabase "Publishable key" (sb_publishable_...). */
    readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
    /**
     * Origin of the deployed API (e.g. https://api.example.com). Unset in
     * development, where the Vite proxy forwards "/api" to localhost:5000.
     */
    readonly VITE_API_URL?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
