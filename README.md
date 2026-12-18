# Dimension Link for KiCad

**Experimental** parametric footprint placement for KiCad 10. Change a driving dimension, preview the new layout, and apply the movement in the PCB Editor.

This is a separate local constraint panel launched from a KiCad plugin action. It is not an extension of KiCad's native dimension-property dialog and does not enforce constraints during ordinary canvas dragging.

## Features

- Signed horizontal and vertical dimensions, and center-to-center distances.
- Fixed anchors, native footprint locks, same-X/same-Y alignment, and equal spacing for three or more footprints.
- Constraint chains: changing one dimension moves connected footprints.
- Placement preview, conflict detection, and stale-preview protection.
- Constraint sidecar files keyed by footprint UUID.
- One native undo transaction per Apply; panel Undo restores the latest Apply's geometry and constraint definitions together.

## Current status

The solver, persistence and transaction orchestration have automated coverage. The supplied demo board parses and exports with KiCad 10.0.5. **Real editor movement, native Undo, plugin toolbar launch, and visual browser acceptance have not yet been verified.** Do not use this experimental version on an original production board; work on a copy.

## Requirements

- macOS Apple Silicon and KiCad 10 for the supplied compiled build.
- Bun 1.4 or later to build from source.
- KiCad's API enabled in **Preferences → Plugins → Enable KiCad API**.
- A saved board open in the PCB Editor. Use exactly one open PCB per KiCad instance.

The plugin uses KiCad's bundled `libnng.1.11.0.dylib`. If your KiCad build uses another NNG library location, set `DIMENSION_LINK_NNG` to its full path before launching the plugin.

## Build and install on macOS

```sh
bun install --frozen-lockfile
bun test
bun run typecheck
bun run build
bun run install-plugin
```

The installer copies the executable and resources to `~/Documents/KiCad/10.0/plugins/org.dimensionlink.kicad`. It refuses to overwrite an existing installation. Enable the API and restart the PCB Editor. The **Dimension Link** action should appear in the plugin toolbar/preferences; toolbar discovery remains unverified in this preview.

The generated folder `dist/dimension-link` is also a portable plugin folder: copy the whole folder, including `plugin.json` and `proto`, into your KiCad 10 plugins directory. No Bun installation is needed to run the compiled executable. This is an IPC executable plugin, not a Plugin and Content Manager package.

For source development, launch from a terminal while a PCB is open:

```sh
bun start
```

When launched by KiCad, the action inherits the exact API socket and session token. Terminal launch uses `/tmp/kicad/api.sock` on macOS; with multiple KiCad instances, launch from KiCad instead.

## First dimension

1. Open `demo/Dimension Link Demo.kicad_pcb` or a copy of your own board.
2. Open **Dimension Link**. It opens a local browser panel.
3. Click **H1**, then **H2**, in the panel or its footprint list. Selection order defines A → B. You can also import selected footprints with **Use KiCad selection**; check the resulting order.
4. Choose **Horizontal distance · ΔX**, enter **45 mm**, and add the constraint. The demo begins with 40 mm between those holes.
5. Inspect the movement preview, then click **Apply to KiCad**. H1 is the automatic anchor for an otherwise floating group; H2 is the dependent item.
6. Save the PCB in KiCad. Change the dimension in the constraint list to preview another value, then Apply.

Dimension labels in the panel diagram focus their editable value. Ordinary KiCad dimension annotations are not driving constraints.

## Relationship semantics

| Relationship | Meaning |
|---|---|
| ΔX | B.x − A.x equals the signed value |
| ΔY | B.y − A.y equals the signed value; KiCad Y grows downward |
| Distance | Euclidean center-to-center distance; the nearby bearing is retained where free |
| Fixed | Preserve the captured origin coordinates |
| Same X | Put footprint origins on one vertical line |
| Same Y | Put footprint origins on one horizontal line |
| Equal X / Y | Consecutive signed spacings on that axis are equal, in pick order |

Fix one or both ends, or add an overall distance, to give equal spacing a useful extent. Otherwise the first picked footprint is automatically grounded and the solver chooses a nearby solution. Radial solutions are local; complicated nonlinear arrangements may be refused even when a distant solution exists.

## Saving and undo

Constraints are stored next to the PCB as `<board>.kicad_pcb.dimension-link.json`. Keep this file with the PCB. Save the board separately in KiCad; Apply never writes the PCB file or autosaves unrelated edits.

**Undo last Apply** restores the previous placement and constraint definitions if no later footprint edits have occurred. KiCad's ordinary Undo restores geometry only; it does not change the sidecar. Refresh after native Undo and edit/reapply the constraints if desired. Only the most recent plugin Apply is available in panel history.

Save As creates a different board identity; constraints are not copied automatically. Copied sidecars containing a different absolute board path are refused. Deleted footprint UUIDs are refused rather than silently rebound to a new part with the same reference.

## Limits

- Constraints act on **footprint origins**, including mounting-hole footprints. Individual pads, pad edges, board edges, track segments and arbitrary graphics are not selectable constraint targets in this version.
- Tracks, vias, zones, board outlines and electrical connectivity are not rerouted. Repair routing and run DRC after placement changes.
- Footprints containing embedded zones or unsupported child item types are refused before mutation. Regular pads, fields, text, graphic shapes, dimensions and reference images have translation support; actual KiCad round-trip verification is still pending.
- Up to 200 constraints and 150 movable footprints per solve; coordinates and driving values are limited to ±2000 mm.
- Constraints apply when you press Apply, not continuously during canvas dragging.
- Windows and Linux packaging are not supplied or tested. The IPC protocol is language-independent, but those platforms need an NNG library and a platform-specific executable build/manifest.

## Privacy

The panel listens only on `127.0.0.1` on a random port. Requests require a session cookie, same-origin validation and a session header. No telemetry, cloud service or network downloads are used by the running plugin. It closes after 30 minutes without requests.

## Development

```sh
bun test
bun run typecheck
```

Tests cover dimension chains, radial constraints, equal spacing, locks, conflict refusal, stale previews, persistence, rollback and restoring the previous placement. Browser rendering and real editor behavior are separate acceptance checks and are not established by these tests.

## License

GPL-3.0-or-later. The `proto` directory contains KiCad's GPL-licensed API definitions; see `THIRD_PARTY.md`.
