# Native KiCad Dimension Link

This directory extends **KiCad 10.0.5** with a native **Constrain Distance** action. The browser prototype is not the intended interaction.

The native app has compiled and launched on macOS Apple Silicon. Actual native creation, driving-value editing and edit undo/redo have been exercised on isolated generated boards. Full acceptance remains pending: editor testing exposed save-reference loss and a disabled drawing layer, and the corrections need a fixed-build replay.

## Interaction

Click **Constrain Distance** in the main toolbar or Place → Dimension menu, pick two snapped points on the actual PCB, and enter the distance in the native dialog. The first picked reference grounds a floating connected component. Edit the resulting dimension through KiCad's normal Properties action; driving dimensions gain a **Driving distance** field.

References capture footprint origins, pad centers, and points on graphic objects. Footprint pads stay rigid within their parent footprint. Two points on the same rigid object are rejected; this milestone moves separate objects rather than editing a footprint's internal geometry. The first point can also be a fixed grid coordinate. Copper tracks and zones are not moved or rerouted.

Linked driving dimensions are solved together. Locked objects stay fixed. Conflicting targets are refused before mutation. Geometry and affected dimension graphics share one native undo transaction.

References are stored in normal board properties under `dimension-link.v1.<dimension UUID>`. This uses the existing `.kicad_pcb` syntax. The current target is the dimension's native measured geometry, so native undo restores that target with the geometry. Undoing creation can leave an inactive reference property; it has no effect without the matching dimension UUID. Use the Dimension Link build to save constrained boards: stock KiCad 10.0.5's GUI property synchronization can discard these custom references. Ordinary KiCad reads the board but does not enforce the constraints.

The separate app has an independent bundle identifier, instance namespace, preference root and plugin document root. It does not replace `/Applications/KiCad`.

## Source and checks

`kicad-10.0.5.patch` adds the action, native picker path, driving-value widget and isolated preference/instance configuration. `driving_dimension.cpp` connects stable references and native commits to the pure geometry kernel in `driving_solver.h`.

```sh
bun scripts/test-native.ts
bun scripts/apply-native.ts /path/to/a/clean/kicad-10.0.5
```

The patch refuses mismatched sources. The official macOS builder is pinned to commit `29c5758a9483ac2923fca7df0fac75342151972b` for dependencies. The **Native KiCad Dimension Link** GitHub workflow builds the source into a separate arm64 app artifact with a three-day retention period.

The first native build has been installed separately and exercised through native controls. Coordinate-click automation is unavailable in the testing environment; keyboard cursor controls and KiCad's native click action exercised the canvas picker. Full acceptance must also cover fixed-build visibility, native creation undo/redo, locked-target refusal and editor save/reopen. `scripts/verify-native-board.ts` checks the saved four-hole acceptance board's geometry and references after the real editor interaction.
