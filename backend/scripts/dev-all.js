"use strict";

/*
 * Runs the API and the analysis worker together as two SEPARATE processes
 * (the worker is still an independent Node process — it is not embedded in
 * the API). This is only a convenience launcher for local development.
 *
 * Ctrl+C stops both.
 */

const { spawn } = require("child_process");

const npm = process.platform === "win32" ? "npm.cmd" : "npm";

const children = [
    spawn(npm, ["run", "dev"], { stdio: "inherit", shell: true }),
    spawn(npm, ["run", "dev:worker"], { stdio: "inherit", shell: true })
];

function shutdown() {
    for (const child of children) {
        if (!child.killed) {
            child.kill("SIGINT");
        }
    }
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

for (const child of children) {
    child.on("exit", (code, signal) => {
        if (signal) {
            return;
        }
        if (code !== 0) {
            shutdown();
            process.exit(code ?? 1);
        }
    });
}
