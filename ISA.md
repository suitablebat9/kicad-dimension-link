---
phase: climbing
progress: 15/22
---

# Standard KiCad driving dimensions

## Ideal State

### L3
Click two PCB points and edit their driving dimension directly inside standard KiCad.

### L2
An installed plugin preserves distance, horizontal, vertical and perpendicular relationships between PCB anchors through native edits and movement of unlocked connected sets.

- Start point picking from the existing PCB Editor.

- Select exactly two snapped points with the mouse.

- Edit Value or move an unlocked connected set live with M.

- Retain stable references, conflict refusal, persistence and native Undo.

### L1
The existing, unmodified KiCad 10.0.5 PCB Editor hosts the plugin. Constrain Distance waits for two explicit mouse selections, opens native Dimension Properties, and updates linked footprint placement when Value changes. Whole-footprint translation and footprint/pad anchors define the supported geometry scope.

## Vision
A mounting-hole spacing change feels like a normal dimension edit: visible on the PCB and reversible in one Undo.

## Direction
The requested interaction is a plugin in standard KiCad: click two points and edit the dimension directly. Historical browser and custom-editor implementations do not satisfy this contract.

## Features

### F3 — Standard editor plugin

- [ ] ISC-P21: Windows x64 has an installable standard-KiCad plugin package with worker, NNG DLL, adapter and toolbar assets, without administrator privileges or Bun required at runtime. Probe: Windows artifact build, installer path/backup tests and packaged file readback.

  Cross-compilation, PE inventory and installer logic tests pass; actual Windows installer execution remains pending the Windows runner.

- [ ] ISC-P22: The installed Windows worker connects to the matching KiCad editor through NNG, starts toolbar commands and preserves native edits and Undo. Probe: Windows transport/control tests plus native KiCad mouse/edit/Undo acceptance. Cross-compilation alone does not close native acceptance.

  Shared NNG protocol fixture passes through the compiled macOS worker. Windows workflow authored; Windows execution and native acceptance remain unavailable here.

- [ ] ISC-P20: Horizontal, vertical and perpendicular each have a distinct visible toolbar button and descriptive tooltip in standard KiCad. Probe: refresh the installed adapter, inspect all three native buttons, and invoke each on a generated board.

  Visible icons verified after refresh in both standard editors; command launch replay remains pending after the native control tool reset.

- [ ] ISC-P17: Two picked anchors can be constrained horizontal or vertical inside standard KiCad, with attached native annotations and persistent references. Probe: native creation and exact axis readback, reopen and regression tests.

- [ ] ISC-P18: Selecting two driving dimensions can constrain their anchor-defined lines perpendicular without collapsing either segment. Probe: rotated/shared-vertex solver tests and native90-degree readback, locked/degenerate refusal.

- [ ] ISC-P19: Geometric relationships compose with distances and retain atomic conflict refusal and native Undo/Redo. Probe: mixed constraint replay, persistence and rejected-update tests.

- [ ] ISC-P16: Holding the mouse button and dragging a linked footprint moves its connected set during the gesture, with no unfinished-preview Undo attempt. Probe: native mouse-down/drag at two positions/release on a disposable routed board; cancellation and one Undo restore exact geometry. The December19 screenshot reopens movement acceptance for this route; selected-M evidence does not cover mouse dragging.

- [x] ISC-P13: Selecting an unlocked linked footprint and pressing M moves its connected footprints and dimensions together throughout the native cursor preview, before placement. Evidence: actual mouse positions (800,550) and (950,450) show H3/H4 and their45 mm dimension moving before placement; Escape restores every coordinate and dimension exactly. Preview-polling regression passes.

- [x] ISC-P14: A component containing locked footprints or fixed anchors cannot start rigid linked movement. Evidence: linkedMoveItems and M dispatch regressions reject before selection changes or native Move. Pending unsolved Value edits retain their preceding baseline for normal solving.

- [x] ISC-P15: Placed native linked movement retains normal Undo/Redo without a second plugin move transaction. Evidence: native M/mouse placement translates H3/H4 by−4.39 mm with H1/H2 unchanged, attached45 mm dimension; one actual native Undo/Redo restores each complete state exactly after a clean fixture reload. Snapshot-consistency regression passes.

- [x] ISC-P12: Installed runtime files remain outside cloud-managed Documents storage. Evidence: local Application Support payload, resolved discovery links, installer readback and successful standard-app fixture startup.

- [x] ISC-P9: Translating a footprint with a 3D model preserves the model payload unchanged. Evidence: native40→45 moves H4 to125; all four model payloads unchanged; unknown-field regression passes.

- [x] ISC-P10: Placing a moved linked footprint preserves driving distances and attached dimension endpoints. Evidence: native Move Exactly+5 moves H4=125→130 and H3=80→85, distance45 and endpoints attached; one native Undo/Redo restores exact coordinates; chain/pad regressions pass. Free-mouse preview is not verified by this replay.

- [x] ISC-P11: A move conflicting with locked anchors is refused atomically. Evidence: native locked-H3 move refuses+5, retains coordinates, endpoints, Value45, lock and model bytes; rollback/Undo regressions pass.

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
| ISC-P21 | Windows x64 compile and package inventory; installer path/backup tests |
| ISC-P22 | Windows named-pipe transport and authenticated control tests; native KiCad acceptance |
| ISC-P20 | Native toolbar capture and command invocation on the generated board |
| ISC-P1 | Installed standard-editor action; code signature checks |
| ISC-P2 | Two mouse button pairs; native dialog; exact endpoint readback |
| ISC-P3 | Native edit; geometry readback; bun test |
| ISC-P4 | Generated-board save/reopen/edit |
| ISC-P5 | Locked edit refusal; solver/service tests |
| ISC-P6 | Native Undo/Redo and exact state readback |
| ISC-P7 | Stale-cursor mouse replay; one-pick Escape cancellation |
| ISC-P8 | Retained-runtime migration; three refreshes; toolbar replay |
| ISC-P9 | Model-bearing native Value edit; unchanged model payload test |
| ISC-P10 | Native Move/place and Undo/Redo; chain/pad regression |
| ISC-P11 | Conflicting move rollback; unrelated edit and Undo regression |
| ISC-P12 | Installed paths and native startup readback |
| ISC-P13 | Native M preview at two mouse positions; cancellation; component closure test |
| ISC-P14 | Locked/fixed component rejection before interactive API call |
| ISC-P15 | Native linked move placement, exact readback and Undo/Redo |
| ISC-P16 | Held-button native drag, two preview positions, release, Escape and Undo on disposable routed board |
| ISC-P17 | Horizontal/vertical native two-pick creation, axis and persistence readback |
| ISC-P18 | Two dimension selection, perpendicular readback and nondegenerate solver tests |
| ISC-P19 | Mixed constraints, atomic refusal, native Undo/Redo |

Evidence and practical limits: [VERIFICATION.md](VERIFICATION.md). Automated checks: `bun test` and `bun run typecheck`. Native checks used only a generated four-hole board.

## Decisions

- December19 correction: the requested route is held-button mouse dragging. Selected-M acceptance did not satisfy that route. Native selection-tool source identifies a missing pre-Move integration hook; ISC-P16 remains blocked on establishing that capability. No drag implementation or release is claimed from this diagnosis.

- The live mouse replay exposed a preview-snapshot race: footprint and dimension reads are separate API calls. During native Move the worker must suspend polling until the host observes the selected items are no longer moving. ISC-P13/P15 now include cancellation without worker alerts or partial-preview adoption; a mismatched-preview regression falsifies this behavior.

- Native Undo can also land between footprint and dimension reads. A state read must bracket the dimension request with matching footprint snapshots, otherwise report a busy snapshot and retry without mutating the board.

- Current native evidence: continuous mouse preview at two separated positions, exact Escape restoration, mouse placement and one native Undo/Redo passed in standard KiCad. The generated fixture was reloaded before final Undo acceptance to clear transient flags retained by earlier rejected API-commit experiments.

- Source diagnosis after cancellation replay: KiCad10.0.5 EDIT_TOOL::Move pushes/reverts its local commit, but the API-supplied commit branch does neither. Linked movement therefore expands selection and invokes the ordinary native Move action, avoiding the API-owned commit path.

- The requested interaction requires cursor-time movement. For unlocked connected components, M starts KiCad's native multi-item movement with connected footprints and their dimensions. This is rigid translation preserving every driving distance, not an IPC solve during the busy drag loop. Locked/fixed components are refused.

- Earlier post-placement acceptance used Move Exactly, native Value editing, native Undo/Redo and locked-move refusal on a generated model-bearing board. Live M acceptance extends this coverage; hover-only M and G remain ordinary KiCad commands.

- Individual footprint placement triggers solving after the editor releases its interactive API busy state. Selected-footprint M uses native connected-set preview; copper is not rerouted.

- The thin ActionPlugin/wx adapter receives mouse button pairs on the drawing panel and its GLCanvas children, forwarding one native cursor-click action per release. It clears the automatically primed origin before accepting picks.

- Capture ends after the second release or Escape. Reload cleanup must survive module replacement, and toolbar activation must resolve the drawing canvas independently of keyboard focus.

- The TypeScript worker owns solving, stable UUID sidecars and transactions. The host adapter contains no geometry solver.

- Detailed local investigation history is retained outside the publication tree. This public contract covers the standard plugin; rejected implementations retain their historical documentation.
