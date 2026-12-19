# Historical implementations

These are records of rejected delivery approaches. Statements of acceptance below refer only to those historical implementations, not the current standard-app plugin. Use the root README for installation and use.

# Dimension Link for KiCad

**Native two-point version:** **tool → two PCB canvas picks → native driving value**. The separate KiCad build has passed its generated-board native acceptance checks on macOS Apple Silicon. See [native/README.md](native/README.md) and [verification](VERIFICATION.md). The browser-based prototype below is historical.

## Native two-point tool

The native version is a separate **KiCad Dimension Link** macOS app, built from KiCad 10.0.5 with an integrated constraint tool.

1. Open the PCB in the **Dimension Link PCB Editor**.
2. Click **Constrain Distance** beside Save, or choose **Place → Draw Dimensions → Constrain Distance**.
3. Pick two snapped PCB points and enter the distance in millimetres.
4. Hover the resulting dimension and press **E**. Change **Driving distance** to move the referenced geometry.

This path uses native KiCad dialogs and undo. It does not need the browser panel or KiCad API server. Supported anchors are footprint origins, pad centres and graphic points; movements translate whole objects. Copper is not rerouted, and points on the same rigid object are refused.

Native checks cover immediate dimension visibility, creation and edit undo/redo, locked-anchor refusal, ordinary dimensions and editor save/reopen. Save constrained boards with **Dimension Link**: stock KiCad 10.0.5 can discard custom driving references when saving. Constraints update when a driving value changes; ordinary dragging does not continuously enforce them.

## Historical browser prototype

Everything below describes the earlier prototype, not the native two-point tool.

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

The solver, persistence, IPC decoding, transaction orchestration and simulated panel interaction have automated coverage. Live KiCad 10.0.5 API checks verify the 40 → 45 mm move, complete translated footprint geometry, saved constraints, panel Undo, native Undo, selection import, and conflict refusal. The supplied demo board also parses and exports with KiCad 10.0.5. **Plugin toolbar launch and visual browser acceptance remain unverified.** Use a copy of your board while this version is experimental.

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

The installer copies the executable and resources to `~/Documents/KiCad/10.0/plugins/org.dimensionlink.kicad`. It refuses to overwrite an existing installation unless you run `bun run install-plugin --update`, which retains a backup. Enable **Preferences → Plugins → Enable KiCad API** in the running KiCad app. If a restart is needed, quit the **entire KiCad application**, including its project manager; reopening only a PCB window can leave old settings active. The **Dimension Link** action is registered for the plugin toolbar/preferences; actual toolbar discovery remains unverified in this preview.

Run `bun scripts/check-install.ts` to distinguish installed files from a responding live API. A saved settings file alone does not prove API activation, and neither check proves toolbar visibility.

The generated folder `dist/dimension-link` is also a portable plugin folder: copy the whole folder, including `plugin.json` and `proto`, into your KiCad 10 plugins directory. No Bun installation is needed to run the compiled executable. This is an IPC executable plugin, not a Plugin and Content Manager package.

For source development, launch from a terminal while a PCB is open:

```sh
bun start
```

When launched by KiCad, the action inherits the exact API socket and session token. Terminal launch uses `/tmp/kicad/api.sock` on macOS; with multiple KiCad instances, launch from KiCad instead.

## First dimension

The toolbar button is a teal dimension arrow above two circles. If updating an already-running KiCad, use **Tools → External Plugins → Refresh Plugins** to reload the icon assets and actions without closing the board.

1. Open `demo/Dimension Link Demo.kicad_pcb` or a copy of your own board.
2. Open **Dimension Link**. It opens a local browser panel.
3. Click **H1**, then **H2**, in the panel or its footprint list. Selection order defines A → B. You can also import selected footprints with **Use KiCad selection**; check the resulting order.
4. Choose **Horizontal distance · ΔX**, enter **45 mm**, and add the constraint. The demo begins with 40 mm between those holes.
5. Inspect the movement preview, then click **Apply to KiCad**. H1 is the automatic anchor for an otherwise floating group; H2 is the dependent item.
6. Save the PCB in KiCad. Change the dimension in the constraint list to preview another value, then Apply.

Dimension labels in the panel diagram focus their editable value. Ordinary KiCad dimension annotations are not driving constraints.

## Relationship semantics

| Relationship | Meaning                                                                        |
| ------------ | ------------------------------------------------------------------------------ |
| ΔX           | B.x − A.x equals the signed value                                              |
| ΔY           | B.y − A.y equals the signed value; KiCad Y grows downward                      |
| Distance     | Euclidean center-to-center distance; the nearby bearing is retained where free |
| Fixed        | Preserve the captured origin coordinates                                       |
| Same X       | Put footprint origins on one vertical line                                     |
| Same Y       | Put footprint origins on one horizontal line                                   |
| Equal X / Y  | Consecutive signed spacings on that axis are equal, in pick order              |

Fix one or both ends, or add an overall distance, to give equal spacing a useful extent. Otherwise the first picked footprint is automatically grounded and the solver chooses a nearby solution. Radial solutions are local; complicated nonlinear arrangements may be refused even when a distant solution exists.

## Saving and undo

Constraints are stored next to the PCB as `<board>.kicad_pcb.dimension-link.json`. Keep this file with the PCB. Save the board separately in KiCad; Apply never writes the PCB file or autosaves unrelated edits.

**Undo last Apply** restores the previous placement and constraint definitions if no later footprint edits have occurred. KiCad's ordinary Undo restores geometry only; it does not change the sidecar. Refresh after native Undo and edit/reapply the constraints if desired. Only the most recent plugin Apply is available in panel history.

Save As creates a different board identity; constraints are not copied automatically. Copied sidecars containing a different absolute board path are refused. Deleted footprint UUIDs are refused rather than silently rebound to a new part with the same reference.

## Limits

- Constraints act on **footprint origins**, including mounting-hole footprints. Individual pads, pad edges, board edges, track segments and arbitrary graphics are not selectable constraint targets in this version.
- Tracks, vias, zones, board outlines and electrical connectivity are not rerouted. Repair routing and run DRC after placement changes.
- Footprints containing embedded zones or unsupported child item types are refused before mutation. Regular pads, fields, text, graphic shapes, dimensions and reference images have translation support. Live round-trip verification covers the demo mounting-hole footprint's pads, fields and circles; the other supported child types have not been exercised live.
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

Tests cover dimension chains, radial constraints, equal spacing, locks, conflict refusal, stale previews, persistence, rollback, panel interactions and restoring the previous placement. Browser rendering remains a separate acceptance check.

With only the generated demo PCB open in KiCad, `bun scripts/verify-live.ts` exercises the live editor API, including native Undo. It refuses any other board path and writes a local, git-ignored report to `evidence/live-api.json`.

## License

GPL-3.0-or-later. The `proto` directory contains KiCad's GPL-licensed API definitions; see `THIRD_PARTY.md`.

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

