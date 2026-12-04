/**
 * Directories that are never scanned for source files.
 */
export const IGNORED_DIRECTORIES = [
    "node_modules",
    ".git",
    "dist",
    "build",
    "coverage",
    ".next",
    "out",
    "vendor",
    ".turbo",
    ".cache",
    ".parcel-cache",
    "storybook-static",
    "venv",
    ".venv",
    "__pycache__",
    "bower_components",
    "tmp"
];

export function isIgnoredDirectory(
    name: string
): boolean {
    return IGNORED_DIRECTORIES.includes(name);
}
