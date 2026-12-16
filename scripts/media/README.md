# Capturing README and walkthrough media

`npm run capture-media` makes the GIFs and screenshots in the README and the welcome walkthrough. It drives a real copy of VS Code with this repository's extension installed. Each capture is a scenario that opens a project, clicks through the extension's UI, and saves a recording or a screenshot. That way the media can be remade whenever the extension or VS Code changes.

## Requirements

- **Linux with a desktop session, or macOS.** The published media were captured on Ubuntu. Run the script from a terminal in the desktop session: VS Code opens a real window, so it won't work over SSH without a display.
- **A display with room for a 960×635 window**, plus its title bar and frame, after any display scaling. For a VM, make its window big enough, or give it a higher resolution.
- **Node.js** at the version in `.nvmrc`, with the repository's dependencies installed (`npm ci`).
- **A Swift toolchain** on `PATH`, including LLDB, which the debugger recordings use. A toolchain from swiftly works. On macOS, the Command Line Tools aren't enough: they can't build SlothCreator, or Vapor's tests, which use XCTest, on macOS. Select Xcode with `xcode-select`, or use a swift.org toolchain.
- **git and unzip**, which prepare the Vapor and SlothCreator projects.
- **Network access** to download VS Code, the LLDB DAP extension from the Marketplace, Vapor and its dependencies from GitHub, and Apple's SlothCreator sample.
- **An empty or missing `~/swift` folder.** See [Folders the script uses](#folders-the-script-uses).

The script checks the requirements it can before it starts, and lists everything that's missing. It checks the display once VS Code's window opens.

## Capturing

To capture everything:

```sh
npm run capture-media
```

To capture only some scenarios:

```sh
npm run capture-media -- --only projectPanel,runTests
```

The scenarios are `createNewProject`, `settings`, `openProject`, `runExecutable`, `runSwiftExecutable`, `debugExecutable`, `toolchainInfo`, `disableInlayHints`, `previewDocumentation`, `projectPanel` and `runTests`. Each one is defined in `scenarios/`, and lists the asset it replaces. `runSwiftExecutable` and `toolchainInfo` make small PNG screenshots, and the others make GIFs.

A full run takes several minutes. The first run takes longer, because it clones Vapor, then builds and tests it with code coverage. The script stops the computer from sleeping while it runs, because sleep would close VS Code's window in the middle of a recording. Don't use the computer while it runs, because the pointer and keyboard focus belong to the capture.

These environment variables change what the script uses:

| Variable | Effect |
|---|---|
| `VSCODE_VERSION` | The VS Code version to download, instead of `DEFAULT_VSCODE_VERSION` in `vscode.ts`. |
| `VSCODE_EXECUTABLE_PATH` | An existing VS Code installation to use, instead of downloading one. |
| `VSCODE_SWIFT_VSIX` | An existing VSIX of the extension to use, instead of building one. |

## Reviewing captures

Captures overwrite the files in `assets/`, so `git status` shows what changed.

To compare a capture with the committed version, VS Code's diff editor shows images side by side and plays GIFs:

```sh
git show HEAD:assets/readme/projectPanel.gif > /tmp/projectPanel-before.gif
code --diff /tmp/projectPanel-before.gif assets/readme/projectPanel.gif
```

Some differences between runs are expected: process IDs, test durations, timestamps and ports, and small changes in timing.

## Folders the script uses

| Folder | What's in it |
|---|---|
| `~/swift` | The projects that scenarios open, so that their paths look like the ones people have. The script creates the folder if it's missing, and when it finishes, or you stop it with Ctrl+C, it removes the projects it made, and the folder too if it created it. It never removes anything it didn't make, so it won't start if the folder has something in it. |
| `.vscode-test/` | Downloaded copies of VS Code, the LLDB DAP extension in `capture-extensions`, and the Vapor clone and SlothCreator download in `capture-projects`, which are kept between runs to save time. `capture-logs` has the last run's logs: `capture.log`, VS Code's logs for each scenario in `logs-<scenario>`, and a screenshot of the window in `failure-<scenario>.png` for each scenario that failed. git ignores the folder, and it's safe to delete. |
| `/tmp/vscode-swift-media-*` | VS Code's user data for each scenario, deleted at the end of the run. |

## Troubleshooting

**"`~/swift` isn't empty."** A previous run was interrupted before it could clean up, or the folder has your own projects in it. Move anything you want to keep, then remove the rest.

**"The display has room for a … window."** The window would be smaller than the capture size, so the window manager would shrink it. Use a higher resolution or less display scaling. In a VM, make its window bigger, or turn off the option that scales the VM's resolution to fit its window.

**"LLDB couldn't run hello_world."** Before the recordings that use the debugger, the script checks that LLDB can launch the program. To reproduce the problem, run the command in the message. On a Linux VM on an Apple M4 or later, some versions of LLDB and GDB can't launch programs, because the CPU has the SME extension but not SVE. To hide SME from the VM, add `arm64.nosme` to the kernel command line. On Ubuntu, add it to `GRUB_CMDLINE_LINUX_DEFAULT` in `/etc/default/grub`, then run `sudo update-grub` and restart.

**A scenario can't find something in the window.** The selectors in `workbench.ts` depend on VS Code's markup, which can change between releases. When you update `DEFAULT_VSCODE_VERSION`, run every scenario, and check `failure-<scenario>.png` and the scenario's logs for any that fail.

**"Couldn't prepare the Vapor clone."** Remove `.vscode-test/capture-projects/vapor`. The next run clones it again and rebuilds it, which takes several minutes.

## Adding or changing a scenario

Scenarios are in `scenarios/`, and `scenarios/index.ts` lists them in the order they run. A scenario names the asset it writes and the project it opens, and its `run` function drives VS Code through `Workbench`, in `workbench.ts`, which has helpers for clicking, hovering, typing, scrolling and expanding views.

- To make a GIF, call `captureRecording`, which can speed up slow parts with `fastForward` and hold the last frame longer with `holdLastFrame`.
- To make a screenshot, call `captureScreenshot` with the elements it should show, and set `deviceScaleFactor: 2` so that it's sharp on high-resolution displays.
- If the scenario uses the debugger, set `debuggedProduct`, so that the script checks LLDB before it starts.
- If it opens its project itself, such as from the Welcome page, set `startsEmpty`.
- If a built-in extension would show something that distracts from the Swift extension, such as its own settings, turn it off with `disabledExtensions`.

Put an asset that the welcome walkthrough uses in `assets/walkthrough/images/`, which is packaged with the extension. Put one that only the README uses in `assets/readme/`, which isn't packaged: when the extension is packaged, the README's images are linked from GitHub instead.

Capture just the scenario you're working on with `--only`.
