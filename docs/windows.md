# Windows x64 development package

This package targets **standard KiCad10.0.x on Windows x64**, including the native distance, horizontal, vertical and perpendicular toolbar commands. It is a development candidate: cross-compilation and installer tests pass, but native Windows KiCad mouse/edit/Undo acceptance has not been performed.

## Install

1. Extract the whole ZIP to a folder. Keep the executable, `lib`, `proto`, `icons` and `legacy` folders together.
2. Run **Install Dimension Link.exe** from the extracted folder. It installs for your Windows account without administrator privileges. Bun is not required.
3. In KiCad enable **Preferences → Plugins → Enable KiCad API**, then restart the standard KiCad application.
4. The PCB Editor toolbar includes distance, horizontal, vertical and right-angle buttons. The same commands appear under **Tools → External Plugins**.

To update an existing installation, run from PowerShell in the extracted folder:

```powershell
& '.\Install Dimension Link.exe' --update
```

Updates keep the old runtime and adapter as backups. The installer refuses unrelated files or folders at its destinations.

The worker is installed in `%LOCALAPPDATA%\Dimension Link\runtime`. The adapter is copied to your Windows Documents folder under `KiCad\10.0\scripting\plugins\dimension_link`. Redirected/OneDrive Documents is resolved through Windows' known-folder API via PowerShell. `KICAD_DOCUMENTS_HOME` and installer `--documents-home <folder>` override that location. Adapter backups stay outside the plugin discovery folder.

Keep the board's sibling `.dimension-link-direct.json` sidecar alongside the PCB. Copper is not rerouted. Selected-footprint **M** is the supported connected-set preview route; held-button connected dragging remains unresolved on all platforms.

## Build

Install Bun and CMake, then build NNG1.11 as a shared Windows x64 library from its upstream source, with `NNG_TESTS=OFF` and `NNG_TOOLS=OFF`. Point the package build at the resulting DLL and license:

```powershell
$env:DIMENSION_LINK_WINDOWS_NNG = 'C:\build\nng.dll'
$env:DIMENSION_LINK_WINDOWS_NNG_LICENSE = 'C:\source\nng\LICENSE.txt'
bun install --frozen-lockfile
bun test
bun run typecheck
bun scripts/build.ts --windows
```

The output is `dist/dimension-link-windows-x64`. The build can also cross-compile on macOS with a Windows x64 NNG DLL. A compiled file on macOS is build evidence, not proof it runs in Windows KiCad.

Windows control messages use a per-account local pipe and a private random control key. The KiCad API still uses NNG's own IPC protocol. `KICAD_API_SOCKET` is honored when provided; otherwise the adapter uses KiCad10's default temporary-directory endpoint, checking the PID-specific pipe when present. The board identity guard refuses a connection to another PCB editor. `DIMENSION_LINK_NNG` can override DLL discovery for development.
