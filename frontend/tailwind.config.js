/** @type {import('tailwindcss').Config} */
export default {
    content: [
        "./index.html",
        "./src/**/*.{ts,tsx}"
    ],
    theme: {
        extend: {
            colors: {
                ink: "#000000",
                muted: "#000000",
                primary: { DEFAULT: "#115e59", hover: "#134e4a" },
                obsidian: {
                    950: "rgba(255, 255, 255, 0.92)",
                    900: "rgba(255, 255, 255, 0.9)",
                    850: "#f8fafc"
                }
            },
            boxShadow: {
                "glass": "0 8px 30px rgba(23, 32, 51, 0.08)",
                "glass-indigo": "0 8px 30px rgba(23, 32, 51, 0.08)",
                "btn-indigo": "0 4px 16px rgba(17, 94, 89, 0.25)"
            },
            fontFamily: {
                sans: ["Manrope", "Segoe UI", "system-ui", "sans-serif"]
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
