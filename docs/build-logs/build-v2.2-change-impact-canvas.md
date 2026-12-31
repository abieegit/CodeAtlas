# Build Log — Build v2.2 — Change Impact canvas

| Field | Value |
| --- | --- |
| Build | v2.2 |
| Name | Change Impact canvas |
| Status | UI only. Understand / check / export logic is unchanged. |
| Date | 2026-12-31 |

## What changed

The Change Impact tab still uses the stored graph and flows. This build only makes the centre map and the right chat easier to use.

### Centre concept map

Pan starts only on empty canvas, not on a box. A short click selects one box. A drag pans the map and does not change selection. Clicking empty space clears the selection. The selected-file card sits as a small overlay so the map does not shrink and shift other boxes under the pointer. Wheel zoom stays on the map viewport.

### Right chat buttons

Understand, starting points, and the verdict scroll in the middle. **Check impact** and **Export for my coding agent** stay in a full-width footer so they are not squeezed after you scroll. Export stays disabled until a check has a verdict. The download is still Markdown (`change-impact.md`), not CSV.

### Buttons across the UI

Liquid buttons keep a minimum size, stay clickable, and keep readable text on hover. Analysis walk, impact walk, and API routes were not changed.
