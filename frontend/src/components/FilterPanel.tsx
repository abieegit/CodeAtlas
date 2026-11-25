import {
    ALL_ENTITY_TYPES,
    ALL_RELATIONSHIP_TYPES,
    FilterState
} from "../graphFilters";

interface Props {
    filters: FilterState;
    onChange: (filters: FilterState) => void;
    selectedId: string | null;
}

function toggle<T>(list: T[], value: T): T[] {
    return list.includes(value)
        ? list.filter((entry) => entry !== value)
        : [...list, value];
}

/*
 * Method and Variable are intentionally not offered as checkboxes: they are
 * not useful at the business level. Their nodes stay enabled (defaultFilters
 * still includes them) so removing the checkbox never hides data.
 */
const VISIBLE_ENTITY_TYPES = ALL_ENTITY_TYPES.filter(
    (type) => type !== "Method" && type !== "Variable"
);

export default function FilterPanel({
    filters,
    onChange,
    selectedId
}: Props) {

    return (
        <div className="flex flex-col gap-3 text-xs">

            <div className="flex items-center justify-between">
                <span className="font-semibold text-neutral-300">Scope</span>
                <div className="flex overflow-hidden rounded border border-neutral-800">
                    {(["application", "full"] as const).map((scope) => (
                        <button
                            key={scope}
                            className={
                                "px-2 py-1 " +
                                (filters.scope === scope
                                    ? "bg-white text-black"
                                    : "text-neutral-400 hover:text-white")
                            }
                            onClick={() => onChange({ ...filters, scope })}
                        >
                            {scope === "application" ? "Application" : "Full"}
                        </button>
                    ))}
                </div>
            </div>

            <fieldset>
                <legend className="mb-1 font-semibold text-neutral-300">
                    Show
                </legend>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                    {VISIBLE_ENTITY_TYPES.map((type) => (
                        <label
                            key={type}
                            className="flex items-center gap-1 text-neutral-400"
                        >
                            <input
                                type="checkbox"
                                checked={filters.nodeTypes.includes(type)}
                                onChange={() =>
                                    onChange({
                                        ...filters,
                                        nodeTypes: toggle(filters.nodeTypes, type)
                                    })
                                }
                            />
                            {type}
                        </label>
                    ))}

                    {ALL_RELATIONSHIP_TYPES.map((type) => (
                        <label
                            key={type}
                            className="flex items-center gap-1 text-neutral-400"
                        >
                            <input
                                type="checkbox"
                                checked={filters.relationshipTypes.includes(type)}
                                onChange={() =>
                                    onChange({
                                        ...filters,
                                        relationshipTypes: toggle(
                                            filters.relationshipTypes,
                                            type
                                        )
                                    })
                                }
                            />
                            {type}
                        </label>
                    ))}
                </div>
            </fieldset>

            <button
                className={
                    "rounded border px-2 py-1 disabled:opacity-40 " +
                    (filters.focusNodeId
                        ? "border-white text-white"
                        : "border-neutral-800 text-neutral-400 hover:text-white")
                }
                disabled={!selectedId && !filters.focusNodeId}
                onClick={() =>
                    onChange({
                        ...filters,
                        focusNodeId: filters.focusNodeId ? null : selectedId
                    })
                }
            >
                {filters.focusNodeId ? "Clear focus" : "Focus selected"}
            </button>
        </div>
    );
}
