import * as fs from "fs";
import * as path from "path";

import {
    parse,
    ParserPlugin
} from "@babel/parser";

import {
    File
} from "@babel/types";

export function parseFile(
    filePath: string
): File {

    const sourceCode = fs.readFileSync(
        filePath,
        "utf-8"
    );

    const extension =
        path.extname(filePath).toLowerCase();

    /*
     * TypeScript files need the "typescript"
     * plugin. Files that may contain JSX
     * (.tsx/.jsx) additionally need the "jsx"
     * plugin. The "jsx" plugin is deliberately
     * not enabled for .ts files so that
     * angle-bracket type assertions still parse.
     */
    const plugins: ParserPlugin[] = [];

    if (
        extension === ".ts" ||
        extension === ".tsx"
    ) {
        plugins.push("typescript");

        /*
         * Decorator-based frameworks (NestJS, TypeORM, class-validator,
         * Angular) put @Decorator() on classes, methods, parameters and
         * properties. Without these plugins every such file threw and was
         * skipped, so those repositories produced a near-empty graph.
         *
         * "decorators-legacy" must be listed before "classProperties".
         */
        plugins.push("decorators-legacy");
        plugins.push("classProperties");
        plugins.push("classPrivateProperties");
        plugins.push("classPrivateMethods");
    }

    if (
        extension === ".tsx" ||
        extension === ".jsx" ||
        extension === ".js"
    ) {
        plugins.push("jsx");
    }

    const options = {
        sourceType: "module" as const,
        plugins,
        ranges: true
    };

    try {
        return parse(sourceCode, options) as File;
    } catch (error) {
        /*
         * A plain .js file can contain either JSX or a comparison.
         * If the JSX plugin rejects the file, parse it again as script.
         */
        if (extension !== ".js") {
            throw error;
        }
        return parse(sourceCode, {
            ...options,
            plugins: plugins.filter((plugin) => plugin !== "jsx")
        }) as File;
    }
}