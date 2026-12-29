import { supabaseAdmin } from "../../database/supabase";

export interface StoredImpact {
    repositoryId: string;
    userId: string;
    requirement: string;
    payload: Record<string, unknown>;
    markdown: string;
    updatedAt: string;
}

const memory = new Map<string, StoredImpact>();

export async function saveImpact(record: StoredImpact): Promise<void> {
    memory.set(record.repositoryId, record);
    if (process.env.NODE_ENV === "test") {
        return;
    }

    const { error } = await supabaseAdmin.from("impact_results").upsert({
        repository_id: record.repositoryId,
        user_id: record.userId,
        requirement: record.requirement,
        payload: record.payload,
        markdown: record.markdown,
        updated_at: record.updatedAt
    });

    if (error) {
        throw new Error(`Could not store the impact result: ${error.message}`);
    }
}

export async function readImpact(
    repositoryId: string,
    userId: string
): Promise<StoredImpact | null> {
    const cached = memory.get(repositoryId);
    if (cached && cached.userId === userId) {
        return cached;
    }
    if (process.env.NODE_ENV === "test") {
        return null;
    }

    const { data, error } = await supabaseAdmin
        .from("impact_results")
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
        requirement: data.requirement,
        payload: data.payload,
        markdown: data.markdown,
        updatedAt: data.updated_at
    };
}
