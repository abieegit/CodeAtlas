import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        environment: "node",
        include: ["src/**/*.test.ts"],
        exclude: ["node_modules", "dist", "extracted", "src/test-fixtures/**"],
        testTimeout: 30000,
        setupFiles: ["src/__tests__/setup.ts"]
    }
});
