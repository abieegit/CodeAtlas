import { describe, expect, it } from "vitest";

import { parse } from "@babel/parser";

import { File } from "@babel/types";

import { extractUiEvents } from "../parser/ui-event.extractor";
import { extractNavigations } from "../parser/navigation.extractor";
import { extractDatabaseOperations } from "../parser/database.extractor";
import { extractStateOperations } from "../parser/state.extractor";

/*
 * Build 08 — evidence extractor unit tests (positive, negative, ambiguous).
 * Parsed from inline source so no fixture IO is required.
 */

function ast(source: string, jsx = false): File {
    return parse(source, {
        sourceType: "module",
        plugins: jsx ? ["typescript", "jsx"] : ["typescript"],
        ranges: true
    }) as File;
}

const FILE = "src/LoginForm.tsx";

const FORM = `
import { useState } from "react";
import { useNavigate } from "react-router-dom";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const navigate = useNavigate();

  async function handleSubmit(event: any) {
    event.preventDefault();
    await fetch("/api/login", { method: "POST" });
    navigate("/dashboard");
  }

  return (
    <form onSubmit={handleSubmit}>
      <input value={email} onChange={(e) => setEmail(e.target.value)} />
      <button onClick={() => {}}>Go</button>
    </form>
  );
}`;

const DB = `
import mongoose from "mongoose";
export const User = mongoose.model("User", schema);

export async function create(req: any, res: any) {
  const user = await User.create({ name: "a" });
  await user.save();
  res.json(user);
}

export async function list(req: any, res: any) {
  return User.find({});
}

export function pick(items: string[]) {
  return items.find((value) => value === "a");
}`;

describe("UI event extraction (Build 08)", () => {

    it("resolves a named handler to its entity and records the component", () => {
        const events = extractUiEvents(
            ast(FORM, true),
            FILE,
            new Set([`function:${FILE}:handleSubmit`])
        );

        const submit = events.find((event) => event.handler === "onSubmit");

        expect(submit?.handlerId).toBe(`function:${FILE}:handleSubmit`);
        expect(submit?.handlerName).toBe("handleSubmit");
        expect(submit?.componentName).toBe("LoginForm");
        expect(submit?.line).toBeGreaterThan(0);
    });

    it("records an inline handler binding without inventing a callable", () => {
        const events = extractUiEvents(ast(FORM, true), FILE, new Set());

        const click = events.find((event) => event.handler === "onClick");

        expect(click).toBeDefined();
        expect(click?.handlerId).toBeNull();
    });

    it("ignores unsupported attributes", () => {
        const events = extractUiEvents(
            ast(`<div data-x="1" onMouseEnter={() => {}} />`, true),
            "src/X.tsx",
            new Set()
        );

        expect(events).toHaveLength(0);
    });
});

describe("navigation extraction (Build 08)", () => {

    it("records a static navigate() target", () => {
        const navigations = extractNavigations(ast(FORM, true), FILE);
        const navigate = navigations.find((entry) => entry.kind === "navigate");

        expect(navigate?.targetPath).toBe("/dashboard");
        expect(navigate?.targetStatic).toBe(true);
    });

    it("marks a computed target as non-static instead of guessing", () => {
        const navigations = extractNavigations(
            ast(`export function go(id: string) { navigate(\`/x/\${id}\`); }`, true),
            "src/go.tsx"
        );

        const navigate = navigations.find((entry) => entry.kind === "navigate");

        expect(navigate).toBeDefined();
        expect(navigate?.targetStatic).toBe(false);
    });

    it("reads the page component out of <Route element={<Page/>}>", () => {
        const navigations = extractNavigations(
            ast(
                `export function App() { return (
                    <Routes>
                        <Route path="/dashboard" element={<Dashboard/>} />
                    </Routes>
                ); }`,
                true
            ),
            "src/App.tsx"
        );

        const route = navigations.find((entry) => entry.kind === "route-def");

        expect(route?.targetPath).toBe("/dashboard");
        expect(route?.componentName).toBe("Dashboard");
    });

    it("records an index route against its parent path", () => {
        const navigations = extractNavigations(
            ast(`const r = <Route index element={<Home/>} />;`, true),
            "src/App.tsx"
        );

        const route = navigations.find((entry) => entry.kind === "route-def");

        expect(route?.targetPath).toBe("/");
        expect(route?.componentName).toBe("Home");
    });

    it("walks nested createBrowserRouter children", () => {
        const navigations = extractNavigations(
            ast(
                `const router = createBrowserRouter([
                    { path: "/", element: <Layout/>, children: [
                        { path: "login", element: <Login/> }
                    ]}
                ]);`,
                true
            ),
            "src/router.tsx"
        );

        const routes = navigations.filter((entry) => entry.kind === "route-def");

        expect(routes.map((entry) => entry.targetPath)).toContain("/login");
        expect(routes.find((entry) => entry.targetPath === "/login")?.componentName).toBe(
            "Login"
        );
    });
});

describe("database operation extraction (Build 08)", () => {

    it("classifies model calls but not array/Map methods", () => {
        const operations = extractDatabaseOperations(ast(DB), "src/user.ts");

        const create = operations.find((operation) => operation.method === "create");
        expect(create?.operation).toBe("create");
        expect(create?.model).toBe("User");
        expect(create?.modelResolved).toBe(true);

        /* Only User.find should be classified — items.find and user.save are not. */
        const finds = operations.filter((operation) => operation.method === "find");
        expect(finds).toHaveLength(1);
        expect(finds[0].model).toBe("User");

        expect(
            operations.some((operation) => operation.method === "save")
        ).toBe(false);
    });

    it("keeps `this.save()` as an ambiguous (unresolved-model) operation", () => {
        const operations = extractDatabaseOperations(
            ast(`class Repo { async persist() { await this.save(); } }`),
            "src/repo.ts"
        );

        const save = operations.find((operation) => operation.method === "save");
        expect(save).toBeDefined();
        expect(save?.modelResolved).toBe(false);
        expect(save?.model).toBeNull();
    });
});

describe("state operation extraction (Build 08)", () => {

    it("records init, setter writes and reads", () => {
        const operations = extractStateOperations(ast(FORM, true), FILE);

        expect(
            operations.some(
                (operation) =>
                    operation.kind === "init" &&
                    operation.stateName === "email" &&
                    operation.setterName === "setEmail"
            )
        ).toBe(true);

        expect(
            operations.some(
                (operation) =>
                    operation.kind === "write" &&
                    operation.setterName === "setEmail"
            )
        ).toBe(true);

        expect(
            operations.some(
                (operation) =>
                    operation.kind === "read" && operation.stateName === "email"
            )
        ).toBe(true);
    });
});
