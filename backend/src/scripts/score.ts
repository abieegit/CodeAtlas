import * as fs from "fs";
import * as path from "path";

import { isCheckpointGold, parseCheckpointGold, parseGold } from "../gold/gold.schema";
import { PredictedFlow, scoreCheckpoints, scoreGold } from "../gold/score-gold";

const repoRoot = path.resolve(__dirname, "../../..");

function fail(message: string, code = 1): never {
    console.error(message);
    process.exit(code);
}

const name = process.argv[2];

if (!name || name.startsWith("--")) {
    fail("Usage: npm run score -- <name>");
}

const analysisPath = path.join(repoRoot, "out", name, "analysis.json");
const goldPath = path.join(repoRoot, "gold", `${name}.json`);

if (!fs.existsSync(analysisPath)) {
    fail(`Missing ${path.relative(repoRoot, analysisPath)}. Run analyze:local first.`);
}

if (!fs.existsSync(goldPath)) {
    fail(
        `Missing ${path.relative(repoRoot, goldPath)}. The owner writes this file. Scoring stopped.`,
        2
    );
}

const analysis = JSON.parse(fs.readFileSync(analysisPath, "utf8")) as {
    predicted?: PredictedFlow[];
};
const rawGold = JSON.parse(fs.readFileSync(goldPath, "utf8")) as unknown;
const predicted = analysis.predicted ?? [];

if (isCheckpointGold(rawGold)) {
    const gold = parseCheckpointGold(rawGold);
    if (gold.workflows.length === 0) {
        fail(`Gold file ${path.relative(repoRoot, goldPath)} has no valid flows after validation.`);
    }
    const report = scoreCheckpoints(gold, predicted);

    console.log(
        [
            "id".padEnd(24),
            "complete".padStart(10),
            "hits".padStart(8)
        ].join(" ")
    );
    for (const flow of report.flows) {
        const hitCount = flow.hits.filter((hit) => hit.hit).length;
        console.log(
            [
                flow.id.padEnd(24),
                (flow.complete ? "yes" : "no").padStart(10),
                `${hitCount}/${flow.hits.length}`.padStart(8)
            ].join(" ")
        );
        if (!flow.complete) {
            console.log(`  ${flow.reason}`);
        }
    }
    console.log(
        `flow recall ${report.flowRecall.toFixed(3)} (${report.flows.filter((flow) => flow.complete).length}/${report.flows.length})`
    );
    console.log(`checkpoint recall ${report.checkpointRecall.toFixed(3)}`);
    console.log(
        `main precision ${report.mainPrecision.toFixed(3)} (${report.mainMatched}/${report.mainListed})`
    );
    process.exit(0);
}

const gold = parseGold(rawGold);
const report = scoreGold(gold, predicted);

console.log(
    [
        "id".padEnd(24),
        "recall".padStart(8),
        "precision".padStart(10),
        "order".padStart(8),
        "evidence".padStart(10)
    ].join(" ")
);

for (const flow of report.flows) {
    console.log(
        [
            flow.id.padEnd(24),
            flow.recall.toFixed(3).padStart(8),
            flow.precision.toFixed(3).padStart(10),
            flow.order.toFixed(3).padStart(8),
            String(flow.evidenceFailures).padStart(10)
        ].join(" ")
    );
}

console.log(
    [
        "mean".padEnd(24),
        report.recall.toFixed(3).padStart(8),
        report.precision.toFixed(3).padStart(10),
        report.order.toFixed(3).padStart(8),
        report.evidenceFailures.toFixed(3).padStart(10)
    ].join(" ")
);
