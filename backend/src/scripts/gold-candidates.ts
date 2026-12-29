import * as fs from "fs";
import * as path from "path";

const repoRoot = path.resolve(__dirname, "../../..");

function fail(message: string): never {
    console.error(message);
    process.exit(1);
}

const name = process.argv[2];

if (!name || name.startsWith("--")) {
    fail("Usage: npm run gold:candidates -- <name>");
}

const analysisPath = path.join(repoRoot, "out", name, "analysis.json");

if (!fs.existsSync(analysisPath)) {
    fail(`Missing ${path.relative(repoRoot, analysisPath)}. Run analyze:local first.`);
}

interface Predicted {
    id: string;
    entry: { file: string; symbol?: string; route?: string };
    steps: unknown[];
}

const analysis = JSON.parse(fs.readFileSync(analysisPath, "utf8")) as {
    repo?: string;
    predicted?: Predicted[];
    flows?: Array<{
        id: string;
        title: string;
        group: string;
        summary: string;
    }>;
};

const lines = [
    `# Entry candidates for ${name}`,
    "",
    "This file is a hint list. It is not the gold file.",
    "Write `gold/" + name + ".json` yourself from reading the application.",
    "Do not copy these rows in as the answer.",
    "",
    `Repository label: ${analysis.repo ?? name}`
];

if (analysis.flows) {
    lines.push(
        `Detected flows: ${analysis.flows.length}`,
        "",
        "| id | title | group | summary |",
        "| --- | --- | --- | --- |"
    );
    for (const flow of analysis.flows) {
        lines.push(
            `| ${flow.id} | ${flow.title} | ${flow.group} | ${flow.summary} |`
        );
    }
} else {
    const flows = analysis.predicted ?? [];
    lines.push(
        `Detected flows: ${flows.length}`,
        "",
        "| id | file | symbol or route | steps |",
        "| --- | --- | --- | --- |"
    );
    for (const flow of flows) {
        const symbol = flow.entry.route ?? flow.entry.symbol ?? "";
        lines.push(
            `| ${flow.id} | ${flow.entry.file} | ${symbol} | ${flow.steps.length} |`
        );
    }
}

const goldDir = path.join(repoRoot, "gold");
fs.mkdirSync(goldDir, { recursive: true });
const target = path.join(goldDir, `${name}.candidates.md`);
fs.writeFileSync(target, lines.join("\n") + "\n");
console.log(`wrote: ${path.relative(repoRoot, target)}`);
console.log("gold json was not written");
