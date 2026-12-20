# Dimension Link for standard KiCad

Pick **two points on your PCB**, then edit the distance in **KiCad's own Dimension Properties**. The plugin translates linked footprints when the value changes, with native Undo/Redo.

The installed version runs in **unmodified KiCad 10.0.5** on macOS Apple Silicon. It uses a small in-process toolbar/startup adapter and a local TypeScript worker. No browser page or alternate KiCad application is part of this workflow.

## Use

1. Open a saved PCB in the standard PCB Editor.
2. Choose **Tools → External Plugins → Constrain Distance**, or its dimension-arrow toolbar button.
3. Pick the first footprint origin or pad centre, then the second. A grid point may also be the fixed first anchor. Wait for the native picking tool to activate before picking.
4. The standard **Dimension Properties** dialog opens automatically after the second point. Change **Value** to a positive distance in millimetres and leave **Override value** checked.
5. Click **OK**. The linked footprint placement and dimension update together.
6. Later, hover/select that dimension and press **E** to change its Value again.
7. To move a floating connected set, **select a linked footprint and press M**. Its connected footprints and dimensions follow the mouse together. Click to place; Escape cancels.

Press **Escape** to cancel picking; an ordinary dimension drawn afterwards remains an annotation.

An otherwise floating constraint group grounds its first reference. Native footprint locks remain fixed. Points on the same rigid footprint are refused. The solver preserves a nearby bearing where free.

### Geometric relationships (development build)

- **Constrain Horizontal**: pick two anchors to keep them at the same Y coordinate. The native annotation reads **H**.

- **Constrain Vertical**: pick two anchors to keep them at the same X coordinate. The native annotation reads **V**.

- **Constrain Perpendicular**: choose two existing Dimension Link distance lines in KiCad's native chooser. Their anchor-defined lines stay at 90°, preserving their driving lengths. The native annotation reads **⊥**.

These commands appear under **Tools → External Plugins** and as separate toolbar buttons beside Constrain Distance: a horizontal line, a vertical line and a right angle. Hover for each command's description. Relationships share the distance solver, footprint locks, sidecar persistence and native Undo/Redo. H/V annotations identify the relation; use the distance dimension's **E** properties to edit a driving length. Native mouse acceptance for the new H/V commands is still pending; see the verification record before relying on this development build.

## Build and install

Requirements: standard macOS Apple Silicon KiCad 10.0.5, its Python action-plugin support, a saved board, and **Preferences → Plugins → Enable KiCad API** enabled. Other operating systems and KiCad releases have not been verified.

A **Windows x64 development package** and per-account installer are also available; see [Windows instructions and verification limits](docs/windows.md). Windows native KiCad acceptance remains pending.

```sh
bun install --frozen-lockfile
bun test
bun run typecheck
bun run build
bun run install-plugin
```

Restart the PCB Editor after installation. Updating uses `bun run install-plugin --update` and retains backups.

The installer keeps the worker and resources in `~/Library/Application Support/Dimension Link/runtime`, outside cloud-managed Documents storage. KiCad discovery links live at `~/Documents/KiCad/10.0/plugins/org.dimensionlink.kicad` and `~/Documents/KiCad/10.0/scripting/plugins/dimension_link`. It does not modify the KiCad application bundle. The compiled worker needs no separate Bun installation. `--offline` installs files without probing a running API; this does not verify activation.

The `dist/dimension-link` folder is a build payload, not a Plugin and Content Manager package. Both the worker and the action-plugin adapter must be installed. The supplied installer handles both.

## Persistence and Undo

Save the PCB normally in KiCad. Keep its sibling `<board>.kicad_pcb.dimension-link-direct.json` file: it stores stable footprint/pad/dimension UUID relationships. The adapter automatically resumes the worker when that board opens.

One native **Undo** restores a driving edit's dimension and geometry together. Creation is also undoable. The worker recognizes previously observed Undo/Redo states and does not reapply them.

Save As and moving/renaming a board do not migrate the sidecar automatically. A mismatched board path or missing referenced object is refused.

## Scope and limits

- Up to **35 active constraints**; driving distances must be greater than zero and at most 2000 mm. Up to 150 movable footprints.

- Whole-footprint translation only. Pad centres can be anchors, but individual pads are not moved within their footprint. Arbitrary graphics, edges and tracks are not movable targets.

- Select a linked footprint, then press **M** to move its unlocked connected set and dimensions in KiCad's native cursor preview. The set translates rigidly, preserving its driving distances. Click to place or press Escape to cancel. Sets tied to locked footprints or fixed anchors cannot translate as a group. This shortcut requires a footprint selection; hover-only M and routing drag commands retain KiCad's ordinary behavior.

- Native Value edits and individual placement commands still trigger the constraint solver after the editor becomes available.

- Copper is not rerouted. Placement changes require routing review and DRC.

- Values accept decimal millimetres, optionally followed by `mm`; expressions and other units are refused.

- Unsupported embedded footprint geometry and inconsistent constraints are refused. Nonlinear arrangements can be refused even when a distant solution exists.

- Ordinary dimensions are annotations unless created with this plugin.

## Implementation and verification

Constraint solving, IPC, sidecars and transaction handling are TypeScript. `legacy/dimension_link/__init__.py` is only the adapter required by KiCad's Python-only in-process ActionPlugin/wx host. The worker uses KiCad's bundled NNG library and a private local Unix control socket.

See [VERIFICATION.md](VERIFICATION.md) for exact native acceptance coverage and remaining limits. Generated boards alone were modified during testing.

The earlier browser prototype and separate custom KiCad build are retained as [historical work](docs/historical.md); neither is needed for the standard-app plugin.

## License

GPL-3.0-or-later. The `proto` directory contains KiCad's GPL-licensed API definitions; see [THIRD_PARTY.md](THIRD_PARTY.md).
