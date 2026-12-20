# Verification — standard KiCad plugin

## Windows x64 — development candidate

Windows source support now includes LocalAppData runtime paths, Documents known-folder installation, an `.exe` launcher without a console popup, bundled NNG DLL discovery, named-pipe control with a private random control key, and guards that avoid Unix ownership/process APIs on Windows. Board identity checks and geometry solving remain shared with macOS.

On macOS,69 automated tests (548 assertions), TypeScript checking and Windows x64 cross-compilation pass. Worker, installer and bundled NNG1.11 DLL read back as x86-64 PE executables. DLL dependency inspection lists Windows system libraries only. Installer tests exercise redirected Documents, retained backups outside discovery, foreign-folder refusal and incomplete-package refusal. An NNG IPC protocol fixture passes through the compiled macOS worker, checking the shared FFI and packaged protobuf lookup; it is not a KiCad UI test.

The Windows workflow builds pinned NNG source, compiles the worker/installer, exercises installation/update and runs a packaged-worker NNG pipe probe on a Windows runner. This workflow has been authored but has **not run** in this session. No Windows desktop is available here. Native Windows toolbar picking, dimension editing, persistence and Undo are **unverified**; ISC-P22 remains open. The Windows ZIP is a development candidate, not a verified Windows release.

## Geometric relationships — development candidate

Toolbar update: installed and refreshed in both the standard project editor and generated-board editor. Viewed native captures show distinct mint horizontal, vertical and right-angle icons beside the distance button. KiCad's bundled ActionPlugin API reads icon_file_name/dark_icon_file_name; correcting the adapter's former property names also restores the distance icon. The tool reset during the subsequent toolbar click-through attempt; command invocation is not counted as verified by that interrupted attempt.

December19,2026: horizontal and vertical relate two PCB anchors; perpendicular relates two anchor-defined driving lines, without rotating footprints. The candidate adds native External Plugins commands and H/V/⊥ annotations in standard KiCad10.0.5. It is not yet a completed release.

| Outcome | Evidence | Result |
| --- | --- | --- |
| Perpendicular native creation | Native chooser selected H1→H2 and H3→H4. API readback preserved both41.231056 mm lengths and a right angle within2 nm relation tolerance; attached marker appeared on the board | Pass |
| Perpendicular native Undo/Redo | Edit menu showed Dimension Link: perpendicular; one Undo restored all four exact initial coordinates and removed the marker; one Redo restored the exact solved state | Pass |
| Horizontal/vertical mouse creation | Automated integration covers both pick completions, geometry and one mixed update/create commit. Native automation left the hardware cursor stale and did not finish picking; that attempt was canceled | Pending native mouse replay |
| Persistence for new kinds | Automated sidecar/anchor-reference tests pass; native save/reopen remains unchecked | Pending native reopen |
| Atomic refusal | Locked H/V solve failures and invalid picks restore temporary geometry before refusal, with unchanged links and no new commit. Perpendicular missing/degenerate/locked inputs refuse before commit | Pass in automated tests |
| Regression suite |65 tests,532 assertions; TypeScript check and compiled build pass | Pass |

The new H/V commands still require native two-click acceptance before a completion claim. The native perpendicular replay used a generated four-hole board only. This work does not resolve the held-button dragging failure below and does not establish Windows support.

## Open held-button drag failure

December19,2026: the principal reported that holding the mouse button and dragging leaves connected footprints behind and shows the Undo-baseline refusal alert. This route is not covered by the selected-footprint M acceptance below. ISC-P16 remains open; v0.5.0 is not accepted as a solution for held-button connected dragging.

KiCad10.0.5 `PCB_SELECTION_TOOL::Main` selects an empty-selection drag target at the drag origin and invokes Move within the same native event. The current Python/wx adapter lacks a verified hook between those operations. No speculative event replay or wrong-target selection patch was installed. The screenshot proves the reported failure; code inspection establishes the missing integration, not a successful native fix.

## Live connected Move

December19,2026: standard unmodified KiCad10.0.5, generated model-bearing four-hole PCB. Selecting H4 and pressing M selects H3/H4 and their driving dimension. Actual authorized macOS mouse movement to two separated positions (800,550) and (950,450) visibly moved both footprints and the45 mm dimension before any placement click. H1/H2 stayed still. Escape restored all footprint coordinates and the complete dimension payload exactly.

After reloading the disposable fixture, a native M followed by actual mouse movement and placement translated both linked footprints by−4.39 mm in X, with H1/H2 unchanged. Readback verified45 mm spacing and attached endpoints. One native Cmd-Z restored the exact baseline coordinates and dimension; Cmd-Shift-Z restored the exact placed state. The native Undo entry was Move. No personal board received acceptance mutations.

The worker suspends polling throughout this native move and resumes when the host observes that selected items are no longer moving. Separate footprint/dimension reads also require matching bracketing footprint snapshots. Automated regressions cover transient mismatches without Undo or mutation. The suite passes51 tests and360 assertions; TypeScript checking passes.

Earlier rejected client-owned move experiments left transient moving flags in the disposable fixture, causing native Undo to omit footprints. Save/reload cleared that test contamination; the final replay above uses the ordinary native Move action with its local commit. No such client-owned move is used by this implementation.

This live path is rigid translation of unlocked floating connected sets, invoked by **selecting a footprint then pressing M**. Components with a locked footprint or fixed grid anchor are refused. Hover-only M, G/routing drag and copper routing are not extended by this feature.

## Connected movement and 3D models

December 18, 2026: standard KiCad 10.0.5, generated four-hole fixture with a Footprint3DModel on each footprint. Native Dimension Properties 40→45 moved H4 from120 to125 mm; all four serialized model payloads remained unchanged. Translation preserves model-relative transforms and opaque model bytes, including fields unknown to the client.

Native Move Exactly +5 mm on H4 moved it125→130 and propagated H3=80→85, maintaining45 mm. API readback confirmed both dimension endpoints followed their footprint anchors. H1/H2 remained at their original coordinates. The Edit menu showed one `Dimension Link: move constrained footprints` Undo entry; actual native Undo and Redo restored each complete state exactly. With H3 locked, another+5 attempt produced a native conflict warning and retained the preceding coordinates, endpoints, dimension Value, lock and model payloads.

The first replay exposed KiCad regenerating the BoardText UUID nested within a footprint Field during Undo. Direct-editor comparison now normalizes those IDs while guarding FieldId, field content, geometry, footprint and pad IDs. Regressions verify both the tolerated identity change and refused content/anchor changes. Native Move Exactly and its mouse-operated dialog were verified; free-mouse cursor preview was not verified by that replay. Solving runs after placement when the API becomes available, rather than continuously during the native dragging preview.

macOS cloud offloading stalled reads of installed icons, adapters, third-party plugins and an earlier generated board. The runtime now resides in local Application Support, with KiCad discovery links in its normal user plugin locations. Successful startup and the native checks above used the local payload and a local generated board. Other installed plugins and personal PCB files were not migrated.

The preceding post-placement release had45 passing tests and339 assertions, including connected chains, pad offsets, locked movement rollback, native Undo-state recognition and unchanged 3D-model bytes. Earlier rows below record their original release coverage.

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
