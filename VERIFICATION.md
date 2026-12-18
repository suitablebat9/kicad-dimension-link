# Verification — December 18, 2026

This is an experimental preview, not a fully visually accepted release.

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
