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
        <div className="flex flex-col gap-3.5 text-xs">

            <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-200">Scope</span>
                <div className="flex overflow-hidden rounded-full border border-white/10 bg-white/[0.03] p-0.5">
                    {(["application", "full"] as const).map((scope) => (
                        <button
                            key={scope}
                            className={
                                "rounded-full px-2.5 py-1 text-[11px] font-medium transition-all " +
                                (filters.scope === scope
                                    ? "bg-indigo-500/30 text-white ring-1 ring-indigo-400/45"
                                    : "text-slate-400 hover:text-white")
                            }
                            onClick={() => onChange({ ...filters, scope })}
                        >
                            {scope === "application" ? "Application" : "Full"}
                        </button>
                    ))}
                </div>
            </div>

            <fieldset>
                <legend className="mb-1.5 font-semibold text-slate-200">
                    Show
                </legend>
                <div className="flex flex-wrap gap-x-3 gap-y-1.5">
                    {VISIBLE_ENTITY_TYPES.map((type) => (
                        <label
                            key={type}
                            className="flex cursor-pointer items-center gap-1.5 text-slate-300 transition-colors hover:text-white"
                        >
                            <input
                                type="checkbox"
                                className="accent-indigo-500"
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
                            className="flex cursor-pointer items-center gap-1.5 text-slate-300 transition-colors hover:text-white"
                        >
                            <input
                                type="checkbox"
                                className="accent-indigo-500"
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
                    "rounded-xl px-3 py-1.5 text-xs font-medium " +
                    (filters.focusNodeId
                        ? "btn-liquid-primary"
                        : "btn-liquid")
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
