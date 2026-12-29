import { z } from "zod";

const goldStepSchema = z.object({
    kind: z.string().min(1),
    file: z.string().min(1),
    symbol: z.string().min(1)
});

const goldEntrySchema = z
    .object({
        kind: z.string().min(1),
        file: z.string().min(1),
        symbol: z.string().min(1).optional(),
        route: z.string().min(1).optional()
    })
    .refine((entry) => Boolean(entry.symbol || entry.route), {
        message: "entry needs a symbol or a route"
    });

const goldWorkflowSchema = z.object({
    id: z.string().min(1),
    entry: goldEntrySchema,
    steps: z.array(goldStepSchema)
});

export const goldFileSchema = z.object({
    repo: z.string().min(1),
    workflows: z.array(goldWorkflowSchema).min(1)
});

const checkpointOutcomeSchema = z.object({
    kind: z.enum(["db", "external", "navigation"]),
    value: z.string().min(1)
});

const checkpointWorkflowSchema = z.object({
    id: z.string().min(1),
    start: z.object({
        file: z.string().min(1),
        symbol: z.string().min(1).optional()
    }),
    route: z.string().min(1).optional(),
    outcome: z.array(checkpointOutcomeSchema)
});

export const checkpointGoldSchema = z.object({
    repo: z.string().min(1),
    workflows: z.array(checkpointWorkflowSchema)
});

export type GoldStep = z.infer<typeof goldStepSchema>;
export type GoldEntry = z.infer<typeof goldEntrySchema>;
export type GoldWorkflow = z.infer<typeof goldWorkflowSchema>;
export type GoldFile = z.infer<typeof goldFileSchema>;
export type CheckpointOutcome = z.infer<typeof checkpointOutcomeSchema>;
export type CheckpointWorkflow = z.infer<typeof checkpointWorkflowSchema>;
export type CheckpointGold = z.infer<typeof checkpointGoldSchema>;

export function parseGold(input: unknown): GoldFile {
    return goldFileSchema.parse(input);
}

export function parseCheckpointGold(input: unknown): CheckpointGold {
    return checkpointGoldSchema.parse(input);
}

export function isCheckpointGold(input: unknown): boolean {
    if (!input || typeof input !== "object") {
        return false;
    }
    const workflows = (input as { workflows?: unknown }).workflows;
    if (!Array.isArray(workflows)) {
        return false;
    }
    if (workflows.length === 0) {
        return true;
    }
    return workflows.some(
        (workflow) =>
            Boolean(workflow) &&
            typeof workflow === "object" &&
            "start" in (workflow as object)
    );
}
