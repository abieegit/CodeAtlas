import { supabaseAdmin } from "../../database/supabase";
import { Flow } from "../../contracts/flow.contract";

export interface StoredFlows {
    repositoryId: string;
    userId: string;
    schemaVersion: number;
    flows: Flow[];
    stats: {
        flowCount: number;
        hiddenNoiseRoots: number;
        totalRoots: number;
        evidenceFailures: number;
        unsupportedReason: string | null;
    };
    computedAt: string;
}

const memory = new Map<string, StoredFlows>();

export async function saveFlowResult(record: StoredFlows): Promise<void> {
    memory.set(record.repositoryId, record);

    if (process.env.NODE_ENV === "test") {
        return;
    }

    const { error } = await supabaseAdmin.from("flow_results").upsert({
        repository_id: record.repositoryId,
        user_id: record.userId,
        schema_version: record.schemaVersion,
        flows: record.flows,
        stats: record.stats,
        computed_at: record.computedAt
    });

    if (error) {
        throw new Error(`Could not store flows: ${error.message}`);
    }
}

export async function readFlowResult(
    repositoryId: string,
    userId: string
): Promise<StoredFlows | null> {
    const cached = memory.get(repositoryId);
    if (cached && cached.userId === userId) {
        return cached;
    }
    if (process.env.NODE_ENV === "test") {
        return null;
    }

    const { data, error } = await supabaseAdmin
        .from("flow_results")
        .select("*")
        .eq("repository_id", repositoryId)
        .eq("user_id", userId)
        .maybeSingle();

    if (error || !data) {
        return null;
    }

    return {
        repositoryId: data.repository_id,
        userId: data.user_id,
        schemaVersion: data.schema_version,
        flows: data.flows,
        stats: data.stats,
        computedAt: data.computed_at
    };
}
