# Install Dimension Link on Windows

For **Windows x64 with standard KiCad 10.0.x**. This is a development preview. Windows CI passed the installer, update and IPC checks; native KiCad mouse interaction remains unverified.

## First installation

1. Open the [Windows download page](https://github.com/suitablebat9/kicad-dimension-link/releases/tag/windows-dev-2026-12-19).

2. Under **Assets**, download **Dimension-Link-Windows-x64-development.zip**. Use this ZIP for installation; the source archives are for developers.

3. Right-click the downloaded ZIP and choose **Extract All**. Open the extracted folder. Keep its files and folders together, including `lib`, `proto`, `icons` and `legacy`. Run the installer from the extracted folder, not from inside the ZIP.

4. Save your open KiCad work and close KiCad, including its Project Manager.

5. Double-click **Install Dimension Link.exe**. Wait for the console to say **Installed**. Press Enter to close it. The installer runs for your Windows account; Bun, Python installation and administrator access are not required.

6. Open standard KiCad and its **PCB Editor**. Open **Preferences → Preferences → Plugins**, then enable **Enable KiCad API**.

7. Close the entire KiCad application again, including the Project Manager, then reopen your project and PCB Editor.

8. The top toolbar contains **Constrain Distance**, **Constrain Horizontal**, **Constrain Vertical** and **Constrain Perpendicular**. Hover over an icon to identify it. They are also under **Tools → External Plugins**.

Open a **saved PCB** before starting a constraint command. Keep the board's sibling `.dimension-link-direct.json` file with the PCB: it stores the constraint relationships.

## If the buttons are missing

1. In the PCB Editor, choose **Tools → External Plugins → Refresh Plugins**.

2. If they are still missing, exit the PCB Editor **and KiCad Project Manager**, then reopen KiCad.

3. Confirm you installed the package under the same Windows account that runs KiCad, and that you are using KiCad **10.0.x**.

The installer prints both installation paths. The worker normally lives at:

```text
%LOCALAPPDATA%\Dimension Link\runtime
```

The adapter lives under your Windows **Documents** folder:

```text
KiCad\10.0\scripting\plugins\dimension_link
```

The installer resolves redirected or OneDrive Documents automatically. If you use a custom KiCad documents location, use the override below.

## If a command cannot connect

Enable **Enable KiCad API** in KiCad's Plugins preferences, save the PCB, and restart all of KiCad. The API connection must belong to the editor containing that PCB.

## Update an existing installation

Download and extract the new Windows ZIP. Open PowerShell in the extracted folder and run:

```powershell
& '.\Install Dimension Link.exe' --update
```

Wait for **Installed**, then restart all of KiCad. Updates keep backups of the old runtime and adapter. The installer refuses to overwrite an unrelated plugin.

For a custom KiCad Documents location:

```powershell
& '.\Install Dimension Link.exe' --update --documents-home 'D:\My Documents'
```

This example installs the adapter under `D:\My Documents\KiCad\10.0\scripting\plugins`. `KICAD_DOCUMENTS_HOME` is also honored. Omit `--update` for a first installation.

## Preview limits

The successful [Windows CI run](https://github.com/suitablebat9/kicad-dimension-link/actions/runs/50576484987) covers the compiled installer/update, 50 automated tests and a packaged-worker NNG IPC round trip. It does not verify native Windows KiCad clicking, dimension editing or Undo.

Held-button connected dragging remains unresolved. Selected-footprint **M** is the existing connected-set preview route. Copper is not rerouted.
