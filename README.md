# Token Studio

Minimal, zero-dependency browser editor for designing tactical wargame counters, organizing per-wargame asset groups, and exporting clean PNGs or `.wargame` packs.

![Token Studio Editor](./media/editor.png)

## Links

- **Open Web App:** https://cushhcishh1.github.io/token-studio/app/
- **Project Page:** https://cushhcishh1.github.io/token-studio/
- **Standalone Offline HTML:** [`token-studio.html`](./token-studio.html) (open directly via `file://`, no server required)
- **Releases:** https://github.com/cushhcishh1/token-studio/releases/latest

## Features

- **Canvas 2D Counter Editor:** Sharp 90° edges, `290×224` oblong stat layout (plus `128×128`, `256×256`, `512×512`), `Shift+Drag` grid snap, center guides, `Alt+Drag` clone, and inline text editing.
- **174 Offline Vector Silhouettes + Wikimedia Commons:** Includes 26 UK/MOD land, naval, air, and air-defence vectors plus 148 NATO/OPFOR silhouettes, and live Wikimedia Commons search for both **SVGs & PNGs** (format filter, sort by most used/newest, pagination, and silhouette tinting).
- **Multi-Select Clean PNG Export:** Select multiple counters in **Wargames** to export clean artwork PNGs (no live data overlays baked in) as a single `.zip` organized by `<group>/<token>.png`, or combined onto a single contact `Sheet (.png)`.
- **Structured Wargame Packs:** Exports schema v4 `.wargame` JSON packs, `orbat.csv`, and `_display` layout CSVs.
