# Build Log — Build v2.1 — Change Impact

| Field | Value |
| --- | --- |
| Build | v2.1 |
| Status | Parts 1–3 built. Plan limits are not enforced. |
| Date | 2026-12-19 |

## Part 1 — repository concept map

The Change Impact tab draws the stored repository as layered rows of boxes. Empty layers are omitted. Long layers collapse behind a count. The map is a canvas: drag to pan, touchpad or wheel to zoom, Fit to reset. Boxes and arrows have more space between them.

## Part 2 — requirement and impact

The right chat reads the requirement, lists the starting points it found, and lets the user remove a wrong one. Check impact walks the stored graph and flows. Affected boxes turn light red with a glow, unrelated boxes fade, and arrows between affected boxes animate. Suggested new files are dashed green. The chat shows Easy, Medium, or Risky, the reasons, the time formula, and the touched flows.

## Part 3 — export

Export for my coding agent downloads one Markdown file. The result is saved so a refresh can still export it. Names that are not in the repo are marked and removed from trust.

## Migration

Apply `backend/supabase/migrations/0004_change_impact.sql` before Check impact can save.
