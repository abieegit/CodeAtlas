import { Journey } from "./journey.types";

export interface JourneyValidationResult {
    journey: Journey;
    valid: boolean;
    droppedStages: number;
    droppedEdges: number;
}

/**
 * Build 8.2 — evidence validation for journeys.
 *
 * Every stage must be backed by an existing graph entity or a recorded file;
 * every edge must connect surviving stages. Anything unsupported is dropped
 * and the journey is marked partial — never displayed as confirmed.
 */
export function validateJourney(
    journey: Journey,
    nodeIds: Set<string>,
    fileSet: Set<string>
): JourneyValidationResult {

    let droppedStages = 0;
    const validStageIds = new Set<string>();

    const stages = journey.stages.filter((stage) => {

        const hasEvidence = stage.evidenceRefs.some((ref) => {
            if (ref.kind === "entity" && ref.id) {
                return nodeIds.has(ref.id);
            }
            return Boolean(ref.filePath && fileSet.has(ref.filePath));
        });

        for (const ref of stage.evidenceRefs) {
            if (ref.kind === "entity" && ref.id && !nodeIds.has(ref.id)) {
                droppedStages += 1;
                return false;
            }
        }

        if (!hasEvidence && stage.sourceReferences.length === 0) {
            droppedStages += 1;
            return false;
        }

        validStageIds.add(stage.id);
        return true;
    });

    let droppedEdges = 0;

    const edges = journey.edges.filter((edge) => {
        if (
            !validStageIds.has(edge.sourceStageId) ||
            !validStageIds.has(edge.targetStageId)
        ) {
            droppedEdges += 1;
            return false;
        }
        return true;
    });

    const branches = journey.branches
        .map((branch) => ({
            ...branch,
            stageId: validStageIds.has(branch.stageId)
                ? branch.stageId
                : stages[0]?.id ?? branch.stageId,
            pathStageIds: branch.pathStageIds.filter((id) =>
                validStageIds.has(id)
            )
        }))
        .filter((branch) => branch.pathStageIds.length > 0);

    const completeness =
        journey.completeness === "complete" &&
        droppedStages === 0 &&
        droppedEdges === 0
            ? "complete"
            : "partial";

    return {
        journey: { ...journey, stages, edges, branches, completeness },
        valid: stages.length > 0,
        droppedStages,
        droppedEdges
    };
}
