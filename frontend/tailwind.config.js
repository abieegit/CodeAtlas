/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{ts,tsx}"
    ],
    theme: {
        extend: {
            colors: {
                obsidian: {
                    950: "#030407",
                    900: "#070910",
                    850: "#0c101b"
                }
            },
            boxShadow: {
                "glass": "0 8px 32px rgba(0, 0, 0, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.08)",
                "glass-indigo": "0 10px 35px -5px rgba(79, 70, 229, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.14)",
                "btn-indigo": "0 4px 20px rgba(99, 102, 241, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.28)"
            },
            keyframes: {
                "fade-slide-up": {
                    "0%": { opacity: "0", transform: "translateY(10px)" },
                    "100%": { opacity: "1", transform: "translateY(0)" }
                },
                "fade-in": {
                    "0%": { opacity: "0" },
                    "100%": { opacity: "1" }
                },
                "scale-in": {
                    "0%": { opacity: "0", transform: "scale(0.96)" },
                    "100%": { opacity: "1", transform: "scale(1)" }
                },
                "shimmer-slow": {
                    "0%": { backgroundPosition: "-200% 0" },
                    "100%": { backgroundPosition: "200% 0" }
                }
            },
            animation: {
                "fade-slide-up": "fade-slide-up 0.35s cubic-bezier(0.16, 1, 0.3, 1) both",
                "fade-in": "fade-in 0.25s ease-out both",
                "scale-in": "scale-in 0.25s cubic-bezier(0.16, 1, 0.3, 1) both",
                "shimmer-slow": "shimmer-slow 3s linear infinite"
            }
        }
    },
    plugins: []
};
