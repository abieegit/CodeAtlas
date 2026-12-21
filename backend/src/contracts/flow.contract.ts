import { z } from "zod";

export const evidenceSchema = z.object({
    file: z.string().min(1),
    startLine: z.number().int().positive(),
    endLine: z.number().int().positive(),
    symbol: z.string().min(1)
});

export const stepSchema = z.object({
    id: z.string().min(1),
    kind: z.enum([
        "ui_event", "page", "navigation", "state", "route", "middleware",
        "handler", "service", "database", "external", "lifecycle"
    ]),
    lane: z.enum(["page", "route", "service", "data", "external"]),
    label: z.string().min(1),
    entityId: z.string(),
    evidence: evidenceSchema,
    origin: z.enum(["static", "heuristic", "llm"]),
    confidence: z.number().min(0).max(1),
    groupId: z.string().optional()
});

export const flowSchema = z.object({
    id: z.string().min(1),
    title: z.string().min(1),
    titleOriginal: z.string().min(1),
    languages: z.array(z.enum(["js", "ts", "python"])),
    actor: z.enum(["user", "admin", "system"]),
    entry: z.object({
        kind: z.string(),
        label: z.string(),
        evidence: evidenceSchema
    }),
    summary: z.string(),
    layers: z.array(z.enum(["page", "route", "service", "data", "external"])),
    score: z.number(),
    steps: z.array(stepSchema),
    edges: z.array(z.object({
        id: z.string(),
        from: z.string(),
        to: z.string(),
        kind: z.enum(["calls", "http", "db", "navigate", "emit", "renders"]),
        label: z.string()
    })),
    gaps: z.array(z.object({
        afterStep: z.string(),
        reason: z.string(),
        candidates: z.array(z.string())
    })),
    groups: z.array(z.object({
        id: z.string(),
        label: z.string(),
        stepIds: z.array(z.string())
    })),
    stats: z.object({
        stepCount: z.number(),
        helperCount: z.number(),
        gapCount: z.number()
    }),
    reworded: z.boolean(),
    triggers: z.array(z.string()).optional(),
    group: z.enum(["Main flows", "Other flows", "Backend flows"])
});

export type Flow = z.infer<typeof flowSchema>;
export type FlowStep = z.infer<typeof stepSchema>;
