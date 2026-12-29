import { describe, expect, it } from "vitest";

import { GraphData, GraphNode } from "../models/graph.types";
import { buildFlows, forbiddenLabel } from "../services/flows/build-flows";

function fn(id: string, name: string, file: string): GraphNode {
    return {
        id,
        type: "Function",
        name,
        filePath: file,
        startLine: 1,
        endLine: 4
    };
}

describe("flow engine", () => {
    it("builds a shop flow across HTTP, a database write, mail, and navigation", () => {
        const submit = "function:pages/Cart.jsx:submitOrder";
        const handler = "function:server.js:addOrder";
        const graph: GraphData = {
            nodes: [
                fn(submit, "submitOrder", "pages/Cart.jsx"),
                fn(handler, "addOrder", "server.js"),
                {
                    id: "file:pages/Cart.jsx",
                    type: "File",
                    name: "Cart.jsx",
                    filePath: "pages/Cart.jsx",
                    startLine: 1,
                    endLine: 20,
                    workflowEvidence: {
                        routes: [],
                        requests: [{
                            method: "POST",
                            url: "/orders",
                            urlStatic: true,
                            client: "fetch",
                            callerId: submit,
                            line: 3
                        }],
                        mounts: [],
                        units: [],
                        unresolved: [],
                        selfCalls: [],
                        external: ["react"],
                        truncated: false,
                        uiEvents: [{
                            handler: "onSubmit",
                            handlerName: "submitOrder",
                            handlerId: submit,
                            componentName: "Cart",
                            filePath: "pages/Cart.jsx",
                            line: 2
                        }],
                        navigations: [{
                            kind: "navigate",
                            targetPath: "/receipt",
                            targetStatic: true,
                            componentName: "Cart",
                            callerId: submit,
                            filePath: "pages/Cart.jsx",
                            line: 5
                        }, {
                            kind: "route-def",
                            targetPath: "/receipt",
                            targetStatic: true,
                            componentName: "Receipt",
                            callerId: null,
                            filePath: "pages/Receipt.jsx",
                            line: 1
                        }]
                    }
                },
                {
                    id: "file:server.js",
                    type: "File",
                    name: "server.js",
                    filePath: "server.js",
                    startLine: 1,
                    endLine: 30,
                    workflowEvidence: {
                        routes: [{
                            method: "POST",
                            path: "/orders",
                            mountPath: "",
                            fullPath: "/orders",
                            handler: "addOrder",
                            handlerId: handler,
                            line: 8,
                            middleware: []
                        }],
                        requests: [],
                        mounts: [],
                        units: [],
                        unresolved: [],
                        selfCalls: [],
                        external: ["express", "nodemailer"],
                        truncated: false,
                        dbOperations: [{
                            operation: "save",
                            method: "save",
                            model: "Order",
                            modelResolved: true,
                            callerId: handler,
                            filePath: "server.js",
                            line: 12
                        }],
                        externalCalls: [{
                            packageName: "nodemailer",
                            method: "sendMail",
                            callerId: handler,
                            filePath: "server.js",
                            line: 14
                        }]
                    }
                }
            ],
            relationships: [{ source: submit, target: handler, type: "CALLS" }]
        };

        const result = buildFlows(graph);
        const flow = result.flows.find((item) => item.summary.includes("POST /orders"));
        expect(flow).toBeTruthy();
        expect(flow?.steps.some((step) => step.kind === "database" && step.label.includes("Order"))).toBe(true);
        expect(flow?.steps.some((step) => step.kind === "external")).toBe(true);
        expect(flow?.steps.some((step) => step.kind === "navigation")).toBe(true);
        expect(result.evidenceFailures).toBe(0);
        expect(result.flows.every((item) => !forbiddenLabel(item.title))).toBe(true);
    });

    it("records a gap for a dynamic URL and hides a state-only root", () => {
        const click = "function:pages/Menu.jsx:toggleMenu";
        const load = "function:pages/Search.jsx:runSearch";
        const graph: GraphData = {
            nodes: [
                fn(click, "toggleMenu", "pages/Menu.jsx"),
                fn(load, "runSearch", "pages/Search.jsx"),
                {
                    id: "file:pages/Menu.jsx",
                    type: "File",
                    name: "Menu.jsx",
                    filePath: "pages/Menu.jsx",
                    startLine: 1,
                    endLine: 8,
                    workflowEvidence: {
                        routes: [],
                        requests: [],
                        mounts: [],
                        units: [],
                        unresolved: [],
                        selfCalls: [],
                        external: ["react"],
                        truncated: false,
                        uiEvents: [{
                            handler: "onClick",
                            handlerName: "toggleMenu",
                            handlerId: click,
                            componentName: "Menu",
                            filePath: "pages/Menu.jsx",
                            line: 2
                        }],
                        stateOperations: [{
                            kind: "write",
                            stateName: "open",
                            setterName: "setOpen",
                            callerId: click,
                            filePath: "pages/Menu.jsx",
                            line: 3
                        }]
                    }
                },
                {
                    id: "file:pages/Search.jsx",
                    type: "File",
                    name: "Search.jsx",
                    filePath: "pages/Search.jsx",
                    startLine: 1,
                    endLine: 10,
                    workflowEvidence: {
                        routes: [{
                            method: "GET",
                            path: "/search",
                            mountPath: "",
                            fullPath: "/search",
                            handler: "search",
                            handlerId: null,
                            line: 1,
                            middleware: []
                        }],
                        requests: [{
                            method: "GET",
                            url: "",
                            urlStatic: false,
                            client: "fetch",
                            callerId: load,
                            line: 4
                        }],
                        mounts: [],
                        units: [],
                        unresolved: [],
                        selfCalls: [],
                        external: [],
                        truncated: false,
                        uiEvents: [{
                            handler: "onSubmit",
                            handlerName: "runSearch",
                            handlerId: load,
                            componentName: "Search",
                            filePath: "pages/Search.jsx",
                            line: 2
                        }]
                    }
                }
            ],
            relationships: []
        };
        const result = buildFlows(graph);
        expect(result.hidden).toBeGreaterThan(0);
        expect(result.flows.some((flow) => flow.gaps.some((gap) => gap.reason === "URL built at runtime"))).toBe(true);
    });

    it("says which stack was detected when nothing can start a flow", () => {
        const graph: GraphData = {
            nodes: [{
                id: "file:src/main.js",
                type: "File",
                name: "main.js",
                filePath: "src/main.js",
                startLine: 1,
                endLine: 2,
                workflowEvidence: {
                    routes: [],
                    requests: [],
                    mounts: [],
                    units: [],
                    unresolved: [],
                    selfCalls: [],
                    external: ["vue", "fastify"],
                    truncated: false,
                    packages: ["vue", "fastify"]
                }
            }],
            relationships: []
        };
        const result = buildFlows(graph);
        expect(result.flows).toEqual([]);
        expect(result.unsupportedReason).toContain("vue");
        expect(result.unsupportedReason).toContain("No supported entry points");
    });

    it("keeps one main flow when the only outcome is navigation", () => {
        const submit = "function:pages/Signup.jsx:signUp";
        const save = "function:pages/Signup.jsx:saveAccount";
        const graph: GraphData = {
            nodes: [
                fn(submit, "signUp", "pages/Signup.jsx"),
                fn(save, "saveAccount", "pages/Signup.jsx"),
                {
                    id: "file:pages/Signup.jsx",
                    type: "File",
                    name: "Signup.jsx",
                    filePath: "pages/Signup.jsx",
                    startLine: 1,
                    endLine: 12,
                    workflowEvidence: {
                        routes: [],
                        requests: [],
                        mounts: [],
                        units: [],
                        unresolved: [],
                        selfCalls: [],
                        external: ["react"],
                        truncated: false,
                        uiEvents: [{
                            handler: "onSubmit",
                            handlerName: "signUp",
                            handlerId: submit,
                            componentName: "Signup",
                            filePath: "pages/Signup.jsx",
                            line: 2
                        }],
                        navigations: [{
                            kind: "navigate",
                            targetPath: "/welcome",
                            targetStatic: true,
                            componentName: "Signup",
                            callerId: submit,
                            filePath: "pages/Signup.jsx",
                            line: 4
                        }]
                    }
                }
            ],
            relationships: [{ source: submit, target: save, type: "CALLS" }]
        };
        const result = buildFlows(graph);
        expect(result.flows.some((flow) => flow.group === "Main flows")).toBe(true);
    });

    it("is deterministic", () => {
        const id = "function:pages/Cart.jsx:submitOrder";
        const graph: GraphData = {
            nodes: [
                fn(id, "submitOrder", "pages/Cart.jsx"),
                {
                    id: "file:a",
                    type: "File",
                    name: "a",
                    filePath: "pages/Cart.jsx",
                    startLine: 1,
                    endLine: 3,
                    workflowEvidence: {
                        routes: [{
                            method: "POST",
                            path: "/orders",
                            mountPath: "",
                            fullPath: "/orders",
                            handler: "submitOrder",
                            handlerId: id,
                            line: 1,
                            middleware: []
                        }],
                        requests: [],
                        mounts: [],
                        units: [],
                        unresolved: [],
                        selfCalls: [],
                        external: [],
                        truncated: false,
                        uiEvents: [{
                            handler: "onSubmit",
                            handlerName: "submitOrder",
                            handlerId: id,
                            componentName: "Cart",
                            filePath: "pages/Cart.jsx",
                            line: 1
                        }],
                        dbOperations: [{
                            operation: "save",
                            method: "save",
                            model: "Order",
                            modelResolved: true,
                            callerId: id,
                            filePath: "pages/Cart.jsx",
                            line: 2
                        }]
                    }
                }
            ],
            relationships: []
        };
        expect(JSON.stringify(buildFlows(graph))).toBe(JSON.stringify(buildFlows(graph)));
    });
});
