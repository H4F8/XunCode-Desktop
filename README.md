<p align="center">
  <img src="docs/assets/banner.png" width="100%" alt="XunCode Desktop for Windows x64">
</p>

<p align="center">
  <strong>Edit a folder of code and run it in PowerShell from the same window.</strong><br>
  XunCode Desktop uses CodeMirror 6 for editing and a local Windows shell for running commands.
</p>

<p align="center">
  <a href="#download"><b>Download</b></a>　·　<a href="#quick-start">Quick start</a>　·　<a href="#gallery">Gallery</a>　·　<a href="#settings">Settings</a>　·　<a href="#plugins">Plugins</a>　·　<a href="#build-from-source">Build</a>　·　<a href="https://github.com/H4F8/XunCode">Android</a>
</p>

## Download

[**Windows x64 builds**](https://github.com/H4F8/XunCode-Desktop/actions/workflows/windows.yml) · [Releases](https://github.com/H4F8/XunCode-Desktop/releases)

1. Sign in to GitHub and open a successful **Build Windows x64** run on `main`.
2. Under **Artifacts**, download **XunCode-Windows-x64**. If the artifact has expired, choose a newer run.
3. Extract the entire ZIP to a writable folder and launch `XunCode.exe`. Keep the DLLs and `ui` folder next to it.

> [!IMPORTANT]
> XunCode stores settings, recent paths and installed plugins in `Profile` beside the executable. Keep this folder when updating. Leave it out when sharing your copy.

## Quick start

Open a folder with <kbd>Ctrl</kbd> + <kbd>K</kbd> and select a file in Explorer. Save with <kbd>Ctrl</kbd> + <kbd>S</kbd>. Open the terminal **after** choosing the folder so PowerShell starts in the project directory.

[![CodeMirror editing habits.mjs above the output of the same script in PowerShell](docs/screenshots/terminal.png)](docs/screenshots/terminal.png)

### Run the example

With Node.js on your PATH, open this repository as a folder and run the [sample script](docs/examples/habits.mjs).

```powershell
node .\docs\examples\habits.mjs
```

```text
Reading · 86%
Running · 57%
Sketching · 36%
```

Change the reading count from `12` to `14`, save and rerun. The first line should now read `Reading · 100%`.

## Compatibility

| Component | What you need |
| --- | --- |
| Windows | x64 Windows 10 with ConPTY (1809 or later), or Windows 11 |
| App runtime | .NET Framework 4.8 and Microsoft Edge WebView2 Runtime |
| Terminal | Windows PowerShell. Install Node.js, Python or other tools separately. |
| Files | UTF-8 text up to 8,000,000 bytes. The editor preserves a UTF-8 BOM and supports LF and CRLF. |
| Interface | Russian. The shortcut table below maps the main actions. |

## Gallery

Select an image to open the full 1920 × 1080 capture. The examples use a local project named Orchid.

| [![Home with recent files and a project tree](docs/screenshots/home.png)](docs/screenshots/home.png) | [![Three open tabs and a JavaScript module](docs/screenshots/editor.png)](docs/screenshots/editor.png) |
| :--- | :--- |
| **Home** · Reopen a file or browse a folder. | **Editor** · Keep source and configuration files together. |
| [![Matches for days across open tabs](docs/screenshots/search.png)](docs/screenshots/search.png) | [![Local plugin commands](docs/screenshots/plugins.png)](docs/screenshots/plugins.png) |
| **Search** · Jump to a line in an open tab. | **Plugins** · Run a command on the current document. |
| [![Font, wrapping and window preferences](docs/screenshots/settings.png)](docs/screenshots/settings.png) | [![New Year theme on the home screen](docs/screenshots/winter.png)](docs/screenshots/winter.png) |
| **Settings** · Adjust the editor and title bar. | **New Year** · Turn snowfall on or off independently. |

## Editing and shortcuts

| Action | Shortcut |
| --- | --- |
| Open a folder / toggle Explorer | <kbd>Ctrl</kbd> + <kbd>K</kbd> / <kbd>Ctrl</kbd> + <kbd>B</kbd> |
| New file / open file / close tab | <kbd>Ctrl</kbd> + <kbd>N</kbd> / <kbd>Ctrl</kbd> + <kbd>O</kbd> / <kbd>Ctrl</kbd> + <kbd>W</kbd> |
| Save / save as | <kbd>Ctrl</kbd> + <kbd>S</kbd> / <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd> |
| Find and replace in this tab | <kbd>Ctrl</kbd> + <kbd>F</kbd> |
| Show or hide PowerShell | <kbd>Ctrl</kbd> + <kbd>&#96;</kbd> |
| Plugin commands | <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd> |
| Settings | <kbd>Ctrl</kbd> + <kbd>,</kbd> |

Use the magnifier on the left to search **open tabs**. Results stop at 100 matching lines. The dot on a tab marks unsaved edits. If another program changes a file, XunCode asks before overwriting it.

Open PNG, JPEG, GIF, WebP, BMP, ICO or AVIF files in read-only tabs. Scroll to zoom, drag to pan and double-click to switch between actual size and fit. The status bar shows dimensions and file size.

## Settings

The gear opens font size, line wrapping and window preferences. Turn off **Заголовок в стиле XunCode** to restore the Windows title bar. The standard theme is the default.

<details>
<summary>Compare the standard and New Year themes</summary>

[![The same workspace at the same scale in both themes](docs/comparisons/themes.png)](docs/comparisons/themes.png)

[Standard](docs/screenshots/home.png) · [New Year](docs/screenshots/winter.png)

</details>

## Plugins

Choose **Плагины → Добавить plugin.json** and select the [selection example](examples/selection/plugin.json). Select some text, open the plugin menu and choose **Показать длину выделения**. The status bar shows the character count.

> [!WARNING]
> Install only plugins you trust. Each worker can read and change the active document.

<details>
<summary>Supported plugin APIs and limits</summary>

The manifest declares `id`, `name` and a relative `main` path. Bundle dependencies into one JavaScript file of up to 2 MB. The default entry point is `main.js`.

- XunCode plugins can export `activate` and `deactivate`, register commands, read selections, insert text and listen for changes, saves and tab switches.
- The Acode adapter includes `setPluginInit`, `setPluginUnmount`, `commands`, `editorManager` and `toast`. Await text and selection operations.
- Workers have no Android UI, marketplace, direct filesystem API or shell access. See the [worker implementation](desktop/ui/plugins.js) for the exact surface.

</details>

## Build from source

Use PowerShell 7 on Windows x64 with Git, Node.js 22, npm, curl and tar. The [build script](desktop/build.ps1) uses the .NET Framework C# compiler, bundles the editor with esbuild and checks the WebView2 SDK archive against a pinned SHA-256 digest.

```powershell
git clone https://github.com/H4F8/XunCode-Desktop.git
cd XunCode-Desktop
npm ci --ignore-scripts
./desktop/build.ps1
./tests/smoke.ps1
./build/XunCode-Windows/XunCode.exe
```

The smoke test uses a separate profile and temporary project under `build`. It exercises the window controls, editing, image previews, plugin commands and PowerShell output.

## Troubleshooting

<details>
<summary>The app shows a blank window or cannot start WebView2</summary>

Check that the WebView2 Runtime is installed. Extract the entire archive again into a folder where your account can create files. Check that `ui/index.html` and `WebView2Loader.dll` are present.

</details>

<details>
<summary>Why is PowerShell still in the previous folder?</summary>

Hiding the panel keeps its session alive. Use `Set-Location` to change folders or choose **Перезапустить** to end that session and start a new one in the current project.

</details>

## License

[Apache License 2.0](LICENSE). The build includes the editor dependency licenses and the WebView2 license and notices.
