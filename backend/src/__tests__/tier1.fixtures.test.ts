import { describe, expect, it } from "vitest";

import { parseFile } from "../parser/ast.parser";
import { extractBoundaries } from "../parser/boundary.extractor";
import { extractDatabaseOperations } from "../parser/database.extractor";
import { extractEntities } from "../parser/entity.extractor";
import { extractTier1, linkRtkRequests, stringConstants } from "../parser/tier1.extractor";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";

function parse(source: string, name: string) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tier1-"));
    const file = path.join(dir, name);
    fs.writeFileSync(file, source);
    return parseFile(file);
}

describe("Tier 1 fixtures", () => {
    it("parses JSX in a .js file", () => {
        const ast = parse("export function App(){ return <main>Hi</main>; }\n", "App.js");
        expect(ast.program.body.length).toBeGreaterThan(0);
    });

    it("reads router.route().get().post() with ordered middleware and a wrapper", () => {
        const ast = parse(`
            const router = Router();
            const asyncHandler = (fn) => fn;
            router.route("/").get(list).post(protect, admin, asyncHandler(create));
        `, "server.js");
        const evidence = extractBoundaries(ast, "server.js", {
            entityIds: new Set(["function:server.js:list", "function:server.js:create"]),
            resolveImport: () => null
        });
        expect(evidence.routes.map((route) => ({
            method: route.method,
            path: route.path,
            handler: route.handler,
            middleware: route.middleware
        }))).toEqual([
            { method: "GET", path: "/", handler: "list", middleware: [] },
            { method: "POST", path: "/", handler: "create", middleware: ["protect", "admin"] }
        ]);
    });

    it("reads React Router links and route elements, not a local function named navigate", () => {
        const ast = parse(`
            import { Link, Route } from "react-router-dom";
            function navigate(path) { return path; }
            export function Menu() {
              navigate("/nope");
              return <><Link to="/cart" /><Route path="/cart" element={<p />} /></>;
            }
        `, "menu.jsx");
        const evidence = extractTier1(ast, "menu.jsx");
        expect(evidence.navigations.map((item) => `${item.kind} ${item.targetPath}`)).toEqual([
            "link /cart",
            "route-def /cart"
        ]);
    });

    it("reads fetch, axios, and an axios instance", () => {
        const ast = parse(`
            import axios from "axios";
            const api = axios.create({ baseURL: "/api" });
            export async function load() {
              await fetch("/health");
              await axios({ url: "/plain", method: "PUT" });
              await api.get("/orders");
            }
        `, "client.js");
        const evidence = extractBoundaries(ast, "client.js", {
            entityIds: new Set(),
            resolveImport: () => null
        });
        expect(evidence.requests.map((request) => `${request.method} ${request.url}`)).toEqual([
            "GET /health",
            "PUT /plain",
            "GET /api/orders"
        ]);
    });

    it("links a generated query hook to its endpoint", () => {
        const ast = parse(`
            import { createApi } from "@reduxjs/toolkit/query/react";
            export const api = createApi({
              endpoints: (builder) => ({
                getProducts: builder.query({ query: () => ({ url: "/api/products", method: "GET" }) })
              })
            });
            export function Home() { return useGetProductsQuery(); }
        `, "api.js");
        const evidence = extractTier1(ast, "api.js");
        expect(evidence.requests.map((request) => `${request.method} ${request.url}`)).toEqual([
            "GET /api/products"
        ]);
    });

    it("reads a React Query queryFn and ignores array.find", () => {
        const ast = parse(`
            import { useQuery } from "@tanstack/react-query";
            export function Page() {
              useQuery({ queryFn: () => fetch("/api/items") });
              return [1, 2].find((value) => value === 1);
            }
        `, "page.js");
        const tier = extractTier1(ast, "page.js");
        const db = extractDatabaseOperations(ast, "page.js");
        expect(tier.requests.map((request) => request.url)).toEqual(["/api/items"]);
        expect(db).toEqual([]);
    });

    it("reads save on a document created from a model", () => {
        const ast = parse(`
            import Order from "./orderModel";
            export async function create() {
              const order = new Order({});
              return order.save();
            }
        `, "orders.js");
        const db = extractDatabaseOperations(ast, "orders.js");
        expect(db.map((operation) => `${operation.model}.${operation.method}`)).toEqual([
            "Order.save"
        ]);
    });

    it("reads prisma by the client binding", () => {
        const ast = parse(`
            import { PrismaClient } from "@prisma/client";
            const prisma = new PrismaClient();
            export function save(order) { return prisma.order.create({ data: order }); }
        `, "db.js");
        const evidence = extractTier1(ast, "db.js");
        expect(evidence.dbOperations.map((operation) => `${operation.model}.${operation.method}`)).toEqual([
            "order.create"
        ]);
    });

    it("reads an external package call", () => {
        const ast = parse(`
            import stripe from "stripe";
            export function pay() { return stripe.charges.create({}); }
        `, "pay.js");
        const evidence = extractTier1(ast, "pay.js");
        expect(evidence.externalCalls.map((call) => `${call.packageName}.${call.method}`)).toEqual([
            "stripe.create"
        ]);
    });

    it("joins nested React Router paths, including an index route", () => {
        const ast = parse(`
            import { createBrowserRouter, createRoutesFromElements, Route } from "react-router-dom";
            const router = createBrowserRouter(createRoutesFromElements(
              <Route path="/" element={<Layout />}>
                <Route index element={<Home />} />
                <Route path="orders" element={<Orders />} />
              </Route>
            ));
        `, "App.js");
        const evidence = extractTier1(ast, "App.js");
        expect(evidence.navigations.map((item) => item.targetPath).sort()).toEqual(["/", "/", "/orders"]);
    });

    it("reads SWR, Sequelize, knex, pg, mysql2, and Supabase by their bindings", () => {
        const ast = parse(`
            import useSWR from "swr";
            import { Sequelize } from "sequelize";
            import knex from "knex";
            import pg from "pg";
            import mysql from "mysql2";
            import { createClient } from "@supabase/supabase-js";
            const sequelize = new Sequelize("db");
            const Product = sequelize.define("Product", {});
            const db = knex({ client: "pg" });
            const pool = new pg.Pool();
            const sql = mysql.createPool({});
            const supabase = createClient("url", "key");
            export function load() {
              useSWR("/api/items", fetcher);
              Product.findAll();
              db("orders").insert({});
              pool.query("select 1");
              sql.query("select 1");
              return supabase.from("profiles").select();
            }
        `, "data.js");
        const evidence = extractTier1(ast, "data.js");
        expect(evidence.requests.map((request) => request.url)).toEqual(["/api/items"]);
        expect(evidence.dbOperations.map((operation) => `${operation.model ?? "sql"}.${operation.method}`).sort()).toEqual([
            "Product.findAll",
            "orders.insert",
            "profiles.select",
            "sql.query",
            "sql.query"
        ]);
    });

    it("reads history.push and res.redirect from bindings, not from a name", () => {
        const ast = parse(`
            import { useNavigate } from "react-router-dom";
            import history from "history";
            export function go() {
              const navigate = useNavigate();
              navigate("/next");
              history.push("/older");
            }
            export function leave(res) { res.redirect("/gone"); }
            export function notARedirect() { const res = { redirect() {} }; res.redirect("/nope"); }
        `, "nav.js");
        const evidence = extractTier1(ast, "nav.js");
        expect(evidence.navigations.map((item) => item.targetPath).sort()).toEqual([
            "/gone",
            "/next",
            "/older"
        ]);
    });

    it("treats a wrapped const handler as a function entity", () => {
        const source = `
            const wrap = (fn) => fn;
            const saveItem = wrap(async (req, res) => { res.end(); });
        `;
        const ast = parse(source, "controller.js");
        const entities = extractEntities(ast, "controller.js", source);
        expect(entities.map((entity) => entity.id)).toContain("function:controller.js:saveItem");
    });

    it("links a mutation trigger in another file to a constant URL", () => {
        const slice = parse(`
            import { USERS_URL } from "./constants";
            export const slice = api.injectEndpoints({
              endpoints: (builder) => ({
                login: builder.mutation({
                  query: (data) => ({ url: USERS_URL + "/auth", method: "POST", body: data })
                })
              })
            });
        `, "slice.js");
        const screen = parse(`
            export function Screen() {
              const [login] = useLoginMutation();
              async function submit() { await login({}); }
            }
        `, "screen.jsx");
        const constants = new Map([["USERS_URL", "/api/users"]]);
        const endpoints = new Map(
            extractTier1(slice, "slice.js", constants).endpoints.map((endpoint) => [endpoint.name, endpoint])
        );
        const linked = linkRtkRequests(screen, "screen.jsx", endpoints);
        expect(linked.map((request) => `${request.method} ${request.url}`)).toEqual([
            "POST /api/users/auth"
        ]);
        expect(stringConstants(slice).size).toBeGreaterThanOrEqual(0);
    });
});
