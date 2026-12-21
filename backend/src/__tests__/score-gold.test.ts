import { describe, expect, it } from "vitest";

import { parseCheckpointGold, parseGold } from "../gold/gold.schema";
import { PredictedFlow, scoreCheckpoints, scoreGold } from "../gold/score-gold";

function gold(steps: Array<{ file: string; symbol: string }>) {
    return parseGold({
        repo: "sample",
        workflows: [
            {
                id: "checkout",
                entry: { kind: "ui_event", file: "client/Cart.jsx", symbol: "submitOrder" },
                steps: steps.map((step) => ({ kind: "function", ...step }))
            }
        ]
    });
}

function predicted(
    steps: Array<{ file: string; symbol: string; evidenceFailure?: boolean }>,
    entrySymbol = "submitOrder"
): PredictedFlow[] {
    return [
        {
            id: "pred-1",
            entry: { file: "client/Cart.jsx", symbol: entrySymbol },
            steps
        }
    ];
}

describe("scoreGold", () => {
    const steps = [
        { file: "client/Cart.jsx", symbol: "submitOrder" },
        { file: "routes/orderRoutes.js", symbol: "addOrderItems" },
        { file: "controllers/orderController.js", symbol: "addOrderItems" }
    ];

    it("scores a perfect match as 1", () => {
        const report = scoreGold(gold(steps), predicted(steps));
        expect(report.recall).toBe(1);
        expect(report.precision).toBe(1);
        expect(report.order).toBe(1);
        expect(report.evidenceFailures).toBe(0);
    });

    it("scores a partial match", () => {
        const report = scoreGold(gold(steps), predicted(steps.slice(0, 2)));
        expect(report.recall).toBeCloseTo(2 / 3);
        expect(report.precision).toBe(1);
        expect(report.order).toBeCloseTo(2 / 3);
    });

    it("penalises wrong order", () => {
        const reversed = [...steps].reverse();
        const report = scoreGold(gold(steps), predicted(reversed));
        expect(report.recall).toBe(1);
        expect(report.precision).toBe(1);
        expect(report.order).toBeCloseTo(1 / 3);
    });

    it("penalises extra predicted steps", () => {
        const report = scoreGold(
            gold(steps),
            predicted([
                ...steps,
                { file: "utils/format.js", symbol: "formatDate" }
            ])
        );
        expect(report.recall).toBe(1);
        expect(report.precision).toBeCloseTo(3 / 4);
        expect(report.order).toBe(1);
    });

    it("scores a missing flow as 0", () => {
        const report = scoreGold(
            gold(steps),
            predicted(steps, "handleLogout")
        );
        expect(report.flows[0].matchedFlow).toBe(false);
        expect(report.recall).toBe(0);
        expect(report.precision).toBe(0);
        expect(report.order).toBe(0);
        expect(report.evidenceFailures).toBe(0);
    });

    it("counts evidence failures without dropping the match", () => {
        const report = scoreGold(
            gold(steps.slice(0, 1)),
            predicted([
                { file: "client\\Cart.jsx", symbol: "submitOrder", evidenceFailure: true }
            ])
        );
        expect(report.recall).toBe(1);
        expect(report.evidenceFailures).toBe(1);
    });

    it("matches a step only once", () => {
        const report = scoreGold(
            gold([
                { file: "a.js", symbol: "save" },
                { file: "a.js", symbol: "save" }
            ]),
            predicted([{ file: "a.js", symbol: "save" }])
        );
        expect(report.recall).toBeCloseTo(0.5);
        expect(report.precision).toBe(1);
    });
});

describe("scoreCheckpoints", () => {
    const gold = parseCheckpointGold({
        repo: "sample",
        workflows: [
            {
                id: "user-login",
                start: { file: "frontend/src/screens/LoginScreen.jsx", symbol: "submitHandler" },
                route: "POST /api/users/auth",
                outcome: [{ kind: "db", value: "User" }]
            }
        ]
    });

    function produced(partial: Partial<PredictedFlow> = {}): PredictedFlow {
        return {
            id: "login",
            main: true,
            entry: {
                file: "frontend/src/screens/LoginScreen.jsx",
                symbol: "submitHandler"
            },
            steps: [
                {
                    file: "frontend/src/screens/LoginScreen.jsx",
                    symbol: "submitHandler",
                    kind: "ui_event"
                },
                {
                    file: "backend/routes/userRoutes.js",
                    symbol: "authUser",
                    kind: "route",
                    label: "POST /api/users/auth",
                    route: "POST /api/users/auth"
                },
                {
                    file: "backend/controllers/userController.js",
                    symbol: "authUser",
                    kind: "database",
                    label: "findOne(User) — read",
                    model: "User"
                }
            ],
            ...partial
        };
    }

    it("counts every checkpoint when the produced flow hits them all", () => {
        const report = scoreCheckpoints(gold, [produced()]);
        expect(report.flowRecall).toBe(1);
        expect(report.checkpointRecall).toBe(1);
        expect(report.mainPrecision).toBe(1);
    });

    it("records a missing route without dropping the start", () => {
        const flow = produced();
        flow.steps = flow.steps.filter((step) => step.kind !== "route");
        const report = scoreCheckpoints(gold, [flow]);
        expect(report.flowRecall).toBe(0);
        expect(report.checkpointRecall).toBeCloseTo(2 / 3);
        expect(report.flows[0].reason).toContain("POST /api/users/auth");
    });

    it("records a missing database outcome", () => {
        const flow = produced();
        flow.steps = flow.steps.filter((step) => step.kind !== "database");
        const report = scoreCheckpoints(gold, [flow]);
        expect(report.flowRecall).toBe(0);
        expect(report.checkpointRecall).toBeCloseTo(2 / 3);
        expect(report.flows[0].reason).toContain("User");
    });

    it("lowers main precision when an extra main flow matches no gold flow", () => {
        const extra: PredictedFlow = {
            id: "logout",
            main: true,
            entry: { file: "frontend/src/components/Header.jsx", symbol: "logoutHandler" },
            steps: [
                {
                    file: "frontend/src/components/Header.jsx",
                    symbol: "logoutHandler",
                    kind: "ui_event"
                }
            ]
        };
        const report = scoreCheckpoints(gold, [produced(), extra]);
        expect(report.flowRecall).toBe(1);
        expect(report.mainPrecision).toBeCloseTo(0.5);
        expect(report.mainListed).toBe(2);
    });

    it("scores zero recall when no produced flow exists", () => {
        const report = scoreCheckpoints(gold, []);
        expect(report.flowRecall).toBe(0);
        expect(report.checkpointRecall).toBe(0);
        expect(report.mainPrecision).toBe(1);
        expect(report.flows[0].reason).toContain("LoginScreen.jsx");
    });
});
