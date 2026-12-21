import { describe, expect, it } from "vitest";

import * as fs from "fs";
import * as path from "path";

const FORBIDDEN = ["proshop", "LoginScreen", "PlaceOrder"];

function sourceFiles(dir: string): string[] {
    const found: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            if (entry.name === "__tests__" || entry.name === "test-fixtures") {
                continue;
            }
            found.push(...sourceFiles(full));
            continue;
        }
        if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
            found.push(full);
        }
    }
    return found;
}

describe("generality", () => {
    it("keeps sample-repo names out of non-test source", () => {
        const root = path.resolve(__dirname, "..");
        const hits: string[] = [];
        for (const file of sourceFiles(root)) {
            const text = fs.readFileSync(file, "utf8");
            for (const word of FORBIDDEN) {
                if (text.includes(word)) {
                    hits.push(`${path.relative(root, file)} contains ${word}`);
                }
            }
        }
        expect(hits).toEqual([]);
    });
});
