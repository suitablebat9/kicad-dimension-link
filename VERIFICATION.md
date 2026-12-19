# Verification — standard KiCad plugin

## Connected movement and 3D models

December 18, 2026: standard KiCad 10.0.5, generated four-hole fixture with a Footprint3DModel on each footprint. Native Dimension Properties 40→45 moved H4 from120 to125 mm; all four serialized model payloads remained unchanged. Translation preserves model-relative transforms and opaque model bytes, including fields unknown to the client.

Native Move Exactly +5 mm on H4 moved it125→130 and propagated H3=80→85, maintaining45 mm. API readback confirmed both dimension endpoints followed their footprint anchors. H1/H2 remained at their original coordinates. The Edit menu showed one `Dimension Link: move constrained footprints` Undo entry; actual native Undo and Redo restored each complete state exactly. With H3 locked, another+5 attempt produced a native conflict warning and retained the preceding coordinates, endpoints, dimension Value, lock and model payloads.

The first replay exposed KiCad regenerating the BoardText UUID nested within a footprint Field during Undo. Direct-editor comparison now normalizes those IDs while guarding FieldId, field content, geometry, footprint and pad IDs. Regressions verify both the tolerated identity change and refused content/anchor changes. Native Move Exactly and its mouse-operated dialog were verified; free-mouse cursor preview was not verified by that replay. Solving runs after placement when the API becomes available, rather than continuously during the native dragging preview.

macOS cloud offloading stalled reads of installed icons, adapters, third-party plugins and an earlier generated board. The runtime now resides in local Application Support, with KiCad discovery links in its normal user plugin locations. Successful startup and the native checks above used the local payload and a local generated board. Other installed plugins and personal PCB files were not migrated.

The current automated suite has45 passing tests and339 assertions, including connected chains, pad offsets, locked movement rollback, native Undo-state recognition and unchanged 3D-model bytes. TypeScript checking passes. Earlier rows below record their original release coverage.

## Earlier picker and persistence acceptance

**Toolbar mouse acceptance passed after reopening the earlier menu-only result.** The supplied recording showed toolbar activation retaining the stale cursor origin. Inspection found toolbar keyboard focus on a control rather than the drawing canvas, plus three retained event handlers in the existing session. The adapter now resolves the drawing canvas explicitly and restores its focus on both mouse down and release before forwarding KiCad's native snapped cursor-click action. Capture ends after the second point or Escape.

KiCad replaces plugin module dictionaries during refresh, so cleanup based only on module globals missed retained handlers. The adapter now retires preceding live filters and timers across those dictionaries. After three actual Refresh Plugins actions, runtime inspection reports exactly one active filter and one timer. The final toolbar replay below then passed. Refreshing the existing main editor also reports one filter and one timer, with its loaded adapter SHA-256 matching the installed file (`9f09265fce446455a38b1c23b2dbf4377dd137f4c183b24a2d53ac5e55edda45`). The private runtime status contains handler counts and an adapter digest, without board contents or click coordinates.

Actual mouse replay in standard KiCad: launch away from the first target; click H3=(80,110), then H1=(80,80). Exactly those two button clicks open native Properties at 30 mm. Editing to 35 mm moves linked geometry; API readback gives endpoints (80.138446,114.999726) and (80,80), separated by 35 mm within rounding tolerance. One native Undo restores the 30 mm dimension, its exact original endpoints, and every original footprint coordinate. Native screenshots show the resulting visible dimension. The mouse-position helper used explicitly authorized macOS cursor controls; button down/up used native app controls. Neither endpoint used Return as test input.

Earlier coordinate-only automation left the hardware cursor behind its displayed software pointer. The authorized cursor-position probe removed that verifier mismatch. Event tracing also established that mouse events originate in GLCanvas, a child of the focused drawing panel; the final handler covers both. Runtime health reports loaded-code identity and active handler counts.

Tested December 18, 2026, against the existing **unmodified KiCad 10.0.5** installation on macOS Apple Silicon. All board mutations used a generated four-hole PCB.

| Outcome | Observed evidence | Result |
| --- | --- | --- |
| Installed standard-app action | Standard PCB Editor → Tools → External Plugins lists Constrain Distance; invoking that actual menu action starts the picker | Pass |
| Toolbar activation after refresh | Three refreshes leave one filter/timer; actual toolbar button then two mouse picks opens Properties=30, edit35 and native Undo pass with no extra radial | Pass |
| Exactly two mouse points | Actual button clicks H3 then H1 open native Properties=30; Undo readback confirms exact endpoints (80,110)–(80,80) | Pass |
| Direct native edit | Change Value 40→45 and OK; API readback gives H3 x=80, H4 x=125, aligned dimension=45; no temporary radial remains | Pass |
| Save/reopen relationships | Save at 45, quit/reopen in stock editor; automatic installed worker loads the UUID sidecar; native 45→50 edit gives H1 x=80 and H2 x=130 | Pass |
| Native Undo/Redo | With installed worker active, one Undo restores H4 x=120 and dimension=40; one Redo restores H4 x=125 and dimension=45 | Pass |
| Creation Undo | Undo creation removes its aligned dimension and leaves no temporary radial | Pass |
| Locked conflict | Lock both generated H3/H4; native 45→60 edit shows a native conflict warning, restores Value=45, retains H3 x=80 / H4 x=125; locks subsequently restored | Pass |
| Transaction and model behavior | Automated tests cover pad offsets, invalid values, lock conflicts, missing references, rollback, persistence, Undo race refusal and retired creation branches | Pass |
| Closed control client | Native replay exposed an EPIPE crash; socket errors are now handled, and installed creation/edit/Undo/Redo replay passes without that crash | Pass |
| Escape isolation | Cancel plugin, draw an ordinary native radial with two picks; readback contains two driving aligned dimensions plus one unlinked radial, with no geometry movement or intercepted Properties dialog; test radial subsequently undone | Pass |
| E shortcut on final build | Actual E opens stock Properties; Value45→46 moves H4 x=125→126; native Undo restores45 and the demo is saved | Pass |
| Normal shutdown | Native Cmd-Q closes stock editor and its worker; process readback contains neither PID | Pass |
| Automated suite | 39 tests, 312 assertions; TypeScript checking passes | Pass |
| Stock editor code | Signed PCB editor executable code and _pcbnew.kiface validate; installer writes only user plugin directories | Pass |

The earlier release checks used keyboard cursor controls. The new mouse replay above supersedes their picker coverage. Menu and dialog interactions used native accessibility controls. Current native screenshot capture renders the actual board and visible 35 mm dimension; earlier blank captures were not visual evidence.

The first point can be a fixed grid point or a footprint/pad anchor; the second must be a footprint/pad anchor. Live checks cover mounting-hole footprint origins; pad offsets and missing-pad behavior have automated coverage.

The full application resource-seal check is **not a pass**: it reports local footprint/symbol library changes, and strict standalone sub-app verification reports the shared Frameworks symlink. No library files or app signatures were repaired or replaced for this plugin. Code-only verification of the standard editor executable and full verification of its PCB engine module pass.

Compiled app/worker archives have no supported artifact kind in the available proof checker: the archive is **UNPROOFED by that checker**, separate from the native functional evidence above.

## Historical implementations

The custom KiCad app and browser panel are rejected delivery paths, retained only for history. Their checks in [docs/historical.md](docs/historical.md) do not establish standard-plugin acceptance.
