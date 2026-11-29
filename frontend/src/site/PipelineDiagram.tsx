/*
 * Build 9.1.2 — a diagram of the pipeline that actually exists in this
 * repository: ZIP → private R2 storage → Postgres job queue → worker →
 * Neo4j → REST API → graph in the browser.
 *
 * Drawn as inline SVG rather than a screenshot because there is no captured
 * product screenshot in the repository, and inventing one would misrepresent
 * the product.
 */

const STEPS = [
    { label: "ZIP upload", detail: "validated server-side" },
    { label: "Private R2", detail: "object storage" },
    { label: "Job queue", detail: "Postgres SKIP LOCKED" },
    { label: "Worker", detail: "parse & extract" },
    { label: "Neo4j", detail: "graph persisted" },
    { label: "REST API", detail: "ownership checked" }
];

export default function PipelineDiagram() {

    const stepWidth = 150;
    const gap = 26;
    const width = STEPS.length * stepWidth + (STEPS.length - 1) * gap;
    const height = 132;

    return (
        <figure className="w-full">
            <div className="overflow-x-auto rounded-lg border border-neutral-800 bg-neutral-950 p-4">
                <svg
                    role="img"
                    aria-label="Pipeline: ZIP upload to private R2 storage, a PostgreSQL job queue, an analysis worker, Neo4j, and the REST API."
                    viewBox={`0 0 ${width} ${height}`}
                    width={width}
                    height={height}
                    className="mx-auto block h-auto max-w-none"
                >
                    <defs>
                        <marker
                            id="pipeline-arrow"
                            markerWidth="8"
                            markerHeight="8"
                            refX="7"
                            refY="4"
                            orient="auto"
                        >
                            <path d="M0,0 L8,4 L0,8 z" fill="#525252" />
                        </marker>
                    </defs>

                    {STEPS.map((step, index) => {
                        const x = index * (stepWidth + gap);
                        return (
                            <g key={step.label}>
                                <rect
                                    x={x}
                                    y={26}
                                    width={stepWidth}
                                    height={80}
                                    rx={8}
                                    fill="#0a0a0a"
                                    stroke="#404040"
                                />
                                <text
                                    x={x + stepWidth / 2}
                                    y={62}
                                    textAnchor="middle"
                                    fill="#ffffff"
                                    fontSize="13"
                                    fontWeight="600"
                                >
                                    {step.label}
                                </text>
                                <text
                                    x={x + stepWidth / 2}
                                    y={82}
                                    textAnchor="middle"
                                    fill="#a3a3a3"
                                    fontSize="11"
                                >
                                    {step.detail}
                                </text>

                                {index < STEPS.length - 1 && (
                                    <line
                                        x1={x + stepWidth + 4}
                                        y1={66}
                                        x2={x + stepWidth + gap - 4}
                                        y2={66}
                                        stroke="#525252"
                                        strokeWidth="1.5"
                                        markerEnd="url(#pipeline-arrow)"
                                    />
                                )}
                            </g>
                        );
                    })}
                </svg>
            </div>
            <figcaption className="mt-2 text-xs text-neutral-500">
                The analysis pipeline, as implemented: uploads are queued and
                processed by a separate worker, then served from Neo4j.
            </figcaption>
        </figure>
    );
}
