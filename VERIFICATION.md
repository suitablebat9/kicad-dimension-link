# Verification — December 18, 2026

## Native editor build

The accepted interaction is the native two-point tool. Native generated-board acceptance passed. The final arm64 app is from [build 50412800205](https://github.com/suitablebat9/kicad-dimension-link/actions/runs/50412800205), source commit `2b22124`.

| Outcome | Evidence | Status |
| --- | --- | --- |
| Separate application | Successful arm64 build, deep strict signature check, unique editor identity and isolated native launch | Passed |
| Native two-point picker | Actual editor measured 40 mm; entering 45 moved the dependent mounting hole by 5 mm and immediately rendered the dimension with its drawing layer initially disabled | Passed |
| Native driving edit | Properties changed 45 to 50 mm; the field matched the selected value after undo instead of restoring the preceding dialog input | Passed |
| Native edit undo/redo | Undo restored 45 mm and the original endpoint; redo restored 50 mm | Passed |
| Creation undo/redo | Undo removed dimension and restored the hole; redo restored both the 45 mm dimension and placement | Passed |
| Save/reopen references | Normal save at 45 mm, quit/reopen, subsequent native driving edit to 50 mm and save; saved-board probes retained geometry, anchor UUIDs and ASSEMBLY=DEMO | Passed |
| Ordinary dimensions | Enabled text override, no driving field; saved REFERENCE annotation with unchanged footprint positions | Passed |
| Locked/conflicting geometry | Native editor refused 50 to 60 mm with both anchors locked; saved-board probe confirmed unchanged geometry; standalone kernel conflict checks pass | Passed |
| Automated checks | 32 Bun tests / 276 assertions, TypeScript checking and standalone C++ kernel | Passed |

Native controls exercised only generated demo boards. Coordinate-click automation is unavailable; KiCad's keyboard cursor controls and native click action exercised the actual canvas picker. No existing personal board was edited.

`bun scripts/test-native.ts` compiles and runs the C++ geometry checks. `scripts/verify-native-board.ts` checks saved acceptance-board geometry, enabled drawing layer, owner/pad references and retained project text variables. A compiled application archive has no supported artifact kind in the proof tool; that artifact is UNPROOFED by that tool, separate from the functional checks above.

App archive SHA-256: `60c9216ce41d6a12ef5b926d50868fb83016cc376a759a963870ba00f2698cd9`.

These checks cover translation-based distance constraints, not automatic routing or continuous enforcement while dragging. Stock KiCad 10.0.5 can read these boards but can discard their driving references when saving; use the Dimension Link build for constrained boards.

## Historical browser prototype

These checks cover the earlier panel implementation, which was rejected as the desired interaction. They do not establish native editor acceptance.

| Check                       | Evidence                                                                                                     | Result                      |
| --------------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------- |
| Automated behavior          | `bun test`: 31 tests, 273 assertions                                                                         | Pass                        |
| Type checking               | `bun run typecheck`                                                                                          | Pass                        |
| Dependency advisories       | `bun audit`                                                                                                  | No vulnerabilities reported |
| Plugin metadata             | Official KiCad IPC plugin JSON schema                                                                        | Pass                        |
| Native executable           | Compiled on macOS Apple Silicon; installed executable starts its local panel server                          | Pass                        |
| Demo PCB parsing            | KiCad 10.0.5 CLI SVG export                                                                                  | Pass                        |
| Driving dimension           | Live KiCad 10.0.5: H1 → H2 spacing changes from 40 to 45 mm; H1 stays fixed                                  | Pass                        |
| Child geometry              | Live readback matches all decoded fields of the translated mounting-hole footprint, including pad and circle | Pass                        |
| Persistence                 | Fresh service session reloads saved constraint UUIDs                                                         | Pass                        |
| Panel Undo                  | Live readback matches the original complete footprint state                                                  | Pass                        |
| Native Undo                 | One `common.Interactive.undo` action restores the original complete footprint state                          | Pass                        |
| Selection import            | Live selection API returns the selected demo UUIDs                                                           | Pass                        |
| Conflict refusal            | Inconsistent dimensions are refused before a transaction                                                     | Pass                        |
| Installed panel API         | Actual installed binary, authenticated HTTP preview/apply/undo against the real demo board                   | Pass                        |
| Cross-origin mutation       | Actual installed binary returns HTTP 403                                                                     | Pass                        |
| Rendered browser appearance | Sanctioned browser verifier has no connected test context                                                    | Not verified                |
| Toolbar clicking            | Native UI verifier is unavailable                                                                            | Not verified                |

The live probes refuse any PCB except this repository's generated demo path. They do not edit existing personal boards. Full local reports are written under the git-ignored `evidence/` directory.

Simulated DOM interaction tests establish event behavior, not browser appearance. API checks establish real board movement, not toolbar discoverability or native dimension-dialog integration. The plugin edits driving dimensions in a separate panel; it does not make KiCad's annotation dimensions editable drivers.
