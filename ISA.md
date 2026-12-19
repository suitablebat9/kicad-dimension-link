---
phase: complete
progress: 8/8
---

# Standard KiCad driving dimensions

## Ideal State

### L3
Click two PCB points and edit their driving dimension directly inside standard KiCad.

### L2
An installed plugin makes footprint placement respond to native dimension edits.

- Start point picking from the existing PCB Editor.

- Select exactly two snapped points with the mouse.

- Edit the native dimension Value to move linked footprints.

- Retain stable references, conflict refusal, persistence and native Undo.

### L1
The existing, unmodified KiCad 10.0.5 PCB Editor hosts the plugin. Constrain Distance waits for two explicit mouse selections, opens native Dimension Properties, and updates linked footprint placement when Value changes. Whole-footprint translation and footprint/pad anchors define the supported geometry scope.

## Vision
A mounting-hole spacing change feels like a normal dimension edit: visible on the PCB and reversible in one Undo.

## Direction
The requested interaction is a plugin in standard KiCad: click two points and edit the dimension directly. Historical browser and custom-editor implementations do not satisfy this contract.

## Features

### F3 — Standard editor plugin

- [x] ISC-P1: Register inside the existing standard editor without replacing its executable or engine. Probe: installed action launch plus executable/engine signature validation; resource-seal limitations are recorded separately.

- [x] ISC-P2: Exactly two actual mouse clicks identify the intended endpoints without a third placement click. Probe: H3=(80,110) then H1=(80,80) opens native Properties=30; API readback confirms those exact anchors.

- [x] ISC-P3: Native dimension Value edits move linked geometry. Probe: actual 30→35 edit and endpoint/footprint readback; earlier 40→45 and 45→50 replays also passed.

- [x] ISC-P4: Saving and reopening preserves stable references. Probe: reopen the generated board and edit its native 45 mm dimension to 50 mm using the automatically resumed worker.

- [x] ISC-P5: Locked or conflicting targets cause no partial geometry update. Probe: locked 45→60 refusal retains coordinates and restores Value; solver tests cover missing references and conflicts.

- [x] ISC-P6: Native Undo restores geometry and dimension coherently. Probe: mouse-created 30→35 edit followed by one Undo restores 30 and all baseline coordinates; earlier Redo and creation-Undo checks passed.

- [x] ISC-P7: Activation never consumes the stale cursor position as an endpoint, from the toolbar as well as the menu. Probe: actual toolbar activation leaves no placed origin; mouse clicks H3 then H1 open Properties=30. Native edit to35 and Undo restore exact anchors (80,110)–(80,80), with no extra radial. The recording reopened the prior menu-only acceptance.

- [x] ISC-P8: Updating a running editor leaves exactly one active plugin filter and timer. Probe: three refreshes retain one filter and one timer, followed by the passing toolbar replay. Refresh in the existing main editor also migrates three retained handlers to one; its runtime adapter digest matches the installed source. Source inspection confirms KiCad removes modules from sys.modules before importing, so module-global cleanup alone cannot meet this criterion.

## Anti-criteria

- No browser page or alternate KiCad executable in the accepted workflow.

- No personal boards changed during acceptance testing.

- No automatic routing, copper edits, or board-file rewriting.

- No board mutation for an unsatisfied system or stale/missing references.

## Test Strategy

| Criterion | Probe |
|---|---|
| ISC-P1 | Installed standard-editor action; code signature checks |
| ISC-P2 | Two mouse button pairs; native dialog; exact endpoint readback |
| ISC-P3 | Native edit; geometry readback; bun test |
| ISC-P4 | Generated-board save/reopen/edit |
| ISC-P5 | Locked edit refusal; solver/service tests |
| ISC-P6 | Native Undo/Redo and exact state readback |
| ISC-P7 | Stale-cursor mouse replay; one-pick Escape cancellation |
| ISC-P8 | Retained-runtime migration; three refreshes; toolbar replay |

Evidence and practical limits: [VERIFICATION.md](VERIFICATION.md). Automated checks: `bun test` and `bun run typecheck`. Native checks used only a generated four-hole board.

## Decisions

- The thin ActionPlugin/wx adapter receives mouse button pairs on the drawing panel and its GLCanvas children, forwarding one native cursor-click action per release. It clears the automatically primed origin before accepting picks.

- Capture ends after the second release or Escape. Reload cleanup must survive module replacement, and toolbar activation must resolve the drawing canvas independently of keyboard focus.

- The TypeScript worker owns solving, stable UUID sidecars and transactions. The host adapter contains no geometry solver.

- Detailed local investigation history is retained outside the publication tree. This public contract covers the standard plugin; rejected implementations retain their historical documentation.
