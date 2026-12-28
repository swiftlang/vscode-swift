# Changelog

## {{releaseVersion}} - {{releaseDate}}

### Fixed

- Changing `swift.packageArguments` now reloads the package, so options such as `--traits` take effect without reloading the window ([#2477](https://github.com/swiftlang/vscode-swift/pull/2477))

## 2.18.1 - 2026-11-18

### Added

- Symbol links in the documentation preview can now be clicked on to jump to the symbol definition ([#2427](https://github.com/swiftlang/vscode-swift/pull/2427))

### Changed

- The extension now requires VS Code 1.91 or later ([#2426](https://github.com/swiftlang/vscode-swift/pull/2426))

### Fixed

- Diagnostics no longer stop updating for a file after one request for them fails ([#2426](https://github.com/swiftlang/vscode-swift/pull/2426))
- The extension no longer runs swiftly every 2 seconds to detect global toolchain changes, which made a network request each time ([#2428](https://github.com/swiftlang/vscode-swift/pull/2428))
- Retry in flight SourceKit-LSP requests after restarting the server ([#2433](https://github.com/swiftlang/vscode-swift/pull/2433))
- The extension no longer runs out of memory and crashes on startup when encountering cyclical symlinks ([#2435](https://github.com/swiftlang/vscode-swift/pull/2435))

## 2.18.0 - 2026-10-28

### Added

- Diagnostics with `remark` severity are now shown in the Problems pane ([#2338](https://github.com/swiftlang/vscode-swift/pull/2338))
- Toolchain changes will now automatically reload the workspace ([#2196](https://github.com/swiftlang/vscode-swift/pull/2196))
- Add a button that installs Swiftly and the latest Swift toolchain to the extension's welcome walkthrough ([#2078](https://github.com/swiftlang/vscode-swift/pull/2078))
- Add syntax highlighing for DocC Tutorial files ([#2320](https://github.com/swiftlang/vscode-swift/pull/2320))
- Add `swift.logFileLogLevel` setting to control the verbosity of the extension's log file ([#2379](https://github.com/swiftlang/vscode-swift/pull/2379))
- Add `trace` option to the `swift.outputChannelLogLevel` setting ([#2379](https://github.com/swiftlang/vscode-swift/pull/2379))

### Changed

- `swift.sourcekit-lsp.serverPath` and `swift.sourcekit-lsp.serverArguments` are now `machine` scoped, so they can only be set in user settings ([#2369](https://github.com/swiftlang/vscode-swift/pull/2369))

### Removed

- The deprecated `swift.diagnostics` setting. Use `swift.outputChannelLogLevel` instead.

### Fixed

- Loading large projects will no longer show the extension as unresponsive ([#1932](https://github.com/swiftlang/vscode-swift/pull/1932))
- Parameterized tests with very large numbers of test cases no longer slow the Test Explorer to a crawl ([#2364](https://github.com/swiftlang/vscode-swift/pull/2364))
- Pressing Ctrl+C in a test run's task terminal no longer hangs the test run and the task queue ([#2420](https://github.com/swiftlang/vscode-swift/pull/2420))
- Capturing a diagnostics bundle will no longer fail if the extension fails to activate ([#2273](https://github.com/swiftlang/vscode-swift/pull/2273))
- Make sure the start of swift-testing runs is not missed ([#2365](https://github.com/swiftlang/vscode-swift/pull/2365))
- Starting a new test run while another is still finishing no longer drops the new run ([#2398](https://github.com/swiftlang/vscode-swift/pull/2398))
- Code coverage reports no longer include build, test and excluded files when the package path contains regular expression characters such as parentheses ([#2410](https://github.com/swiftlang/vscode-swift/pull/2410))
- Saving Package.swift no longer clears the package's compiler errors from the Problems view ([#2405](https://github.com/swiftlang/vscode-swift/pull/2405))
- Unediting a dependency with uncommitted changes now asks whether to force it, and dismissing the prompt keeps the changes ([#2404](https://github.com/swiftlang/vscode-swift/pull/2404))
- Removing a folder while its tests are being discovered no longer starts a build that keeps running after the folder is gone ([#2419](https://github.com/swiftlang/vscode-swift/pull/2419))
- Saving Package.swift repeatedly no longer queues duplicate `swift package resolve` runs ([#2407](https://github.com/swiftlang/vscode-swift/pull/2407))
- Test Explorer and playground code lenses now update while editing files in packages whose names share a prefix with another package ([#2408](https://github.com/swiftlang/vscode-swift/pull/2408))

## 2.16.7 - 2026-08-10

### Added

- Add **Clean Build Folder** automatically generated task to remove all build artifacts ([#2280](https://github.com/swiftlang/vscode-swift/pull/2280))

### Fixed
- Reveal the task terminal when clicking the Swift build status item instead of showing a popup ([#2254](https://github.com/swiftlang/vscode-swift/pull/2254))
- Update sourcekit-lsp schema logic for new branch structure ([#2270](https://github.com/swiftlang/vscode-swift/pull/2270))
- Work around an issue in older lldb-dap binaries where breakpoints would show up as unresolved even when they were hit ([#2283](https://github.com/swiftlang/vscode-swift/pull/2283))
- Stop assuming that `swift.path` will point at a directory named `bin` ([#2288](https://github.com/swiftlang/vscode-swift/pull/2288))
- Fixed code coverage information only showing for the first test target when buildnig with swift-build ([#2296](https://github.com/swiftlang/vscode-swift/pull/2296))
- Fixed test run never completing when stopping a debug session ([#2329](https://github.com/swiftlang/vscode-swift/pull/2329))

## 2.16.6 - 2026-06-04

### Fixed

- Packages that produced a warning during `swift package resolve` would not load ([#2262](https://github.com/swiftlang/vscode-swift/pull/2262))
- Override VS Code setting git `safe.bareRepository` to allow SwiftPM to resolve dependencies ([#2266](https://github.com/swiftlang/vscode-swift/pull/2266))
- Fix debug sessions not being launched when swiftly is using an Xcode toolchain ([#2268](https://github.com/swiftlang/vscode-swift/pull/2268))

## 2.16.5 - 2026-05-26

### Added

- Add `swift.sourcekit-lsp.includeDeclarationInFindAllReferences` setting to control whether the symbol declaration is included in Find All References results ([#2236](https://github.com/swiftlang/vscode-swift/pull/2236))
- Add support for [swift-testing warnings](https://github.com/swiftlang/swift-evolution/blob/main/proposals/testing/0013-issue-severity-warning.md) ([#2244](https://github.com/swiftlang/vscode-swift/pull/2244))

### Fixed

- Fix swift-testing timeout when doing a Run All tests w/ multiple test targets when using swift-build ([#2207](https://github.com/swiftlang/vscode-swift/pull/2207))
- Run toolchain executables via `swiftly run <tool>` when the active toolchain is managed by swiftly ([#2177](https://github.com/swiftlang/vscode-swift/pull/2177))
- Run toolchain executables via `xcrun <tool>` when the active toolchain is managed by Xcode ([#2253](https://github.com/swiftlang/vscode-swift/pull/2253))
- Fix swift.buildPath being ignored by swift package plugin tasks ([#2235](https://github.com/swiftlang/vscode-swift/pull/2235))
- Fix nightly toolchains providing a value to `--swift-testing-event-stream-version` that swift-testing doesn't support ([#2247](https://github.com/swiftlang/vscode-swift/pull/2247))
- Fix error during toolchain selection when swiftly has no active toolchain ([#2246](https://github.com/swiftlang/vscode-swift/pull/2246))

## 2.16.4 - 2026-04-21

### Added

- Add `${binPath}` variable substitution for launch configuration program paths ([#2184](https://github.com/swiftlang/vscode-swift/pull/2184))

### Fixed

- Fix false positive workspace detection for non-Swift projects with `build/` or `out/` directories ([#2156](https://github.com/swiftlang/vscode-swift/pull/2156))
- Fix build status notification to show a determinate progress bar ([#2188](https://github.com/swiftlang/vscode-swift/pull/2188))
- Fix debugging when running tests with the swiftbuild build system ([#2191](https://github.com/swiftlang/vscode-swift/pull/2191))

## 2.16.3 - 2026-04-02

### Added

- Warn when the build folder is locked by another SwiftPM process ([#2168](https://github.com/swiftlang/vscode-swift/pull/2168))

### Fixed

- Refresh tests in the test explorer when background indexing completes ([#2164](https://github.com/swiftlang/vscode-swift/pull/2164))
- Fix infinite loop on startup when swift-package-manager has a lock on the package being opened ([#2174](https://github.com/swiftlang/vscode-swift/pull/2174))

## 2.16.2 - 2026-03-17

### Added

- Add `swift.ignoreSwiftVersionFile` setting to ignore the toolchain set in `.swift-version` files ([#2073](https://github.com/swiftlang/vscode-swift/pull/2073))

### Fixed

- Swift-testing test runs are marked as 'started' in the UI immediately, not after compilation finishes ([#2079](https://github.com/swiftlang/vscode-swift/pull/2079))
- Fix legacy boolean setting values for `swift.sourcekit-lsp.backgroundIndexing` not being recognized ([#2092](https://github.com/swiftlang/vscode-swift/pull/2092))
- Launch configurations defined in multi-root workspaces were unable to find the appropriate folder to run in ([#2105](https://github.com/swiftlang/vscode-swift/pull/2105))
- Ignoring the dialog to use the toolchain defined in `.swift-version` would prevent extension acitvation ([#2107](https://github.com/swiftlang/vscode-swift/pull/2107))
- Avoid rapidly resolving packages during rebases ([#2125](https://github.com/swiftlang/vscode-swift/pull/2125))
- Fix typo in Swift extension setting ([#2130](https://github.com/swiftlang/vscode-swift/pull/2130))
- Fix icon for build progress jittering in the status bar ([#2150](https://github.com/swiftlang/vscode-swift/pull/2150))

## 2.16.1 - 2026-02-02

### Fixed

- Fixed extension activation issues involving swiftly ([#2066](https://github.com/swiftlang/vscode-swift/pull/2066))
- Fixed not all settings notifying the user when malformed ([#2086](https://github.com/swiftlang/vscode-swift/pull/2086))

## 2.16.0 - 2026-01-28

### Added

- Show progress when describing/listing dependencies on package load ([#2028](https://github.com/swiftlang/vscode-swift/pull/2028))
- Drop support for Swift 5.8 ([#1853](https://github.com/swiftlang/vscode-swift/pull/1853))
- An official public API for the Swift extension that can be used by other Visual Studio Code extensions ([#2030](https://github.com/swiftlang/vscode-swift/pull/2030))
- Add support for installing the swiftly toolchain manager ([1881](https://github.com/swiftlang/vscode-swift/pull/1881))

### Fixed

- Fix the wrong toolchain being shown as selected when using swiftly v1.0.1 ([#2014](https://github.com/swiftlang/vscode-swift/pull/2014))
- Fix extension displaying SwiftPM's project view and automatic build tasks even when `disableSwiftPackageManagerIntegration` was true ([#2011](https://github.com/swiftlang/vscode-swift/pull/2011))
- Validate extension settings and warn if they are invalid ([#2016](https://github.com/swiftlang/vscode-swift/pull/2016))
- Show the Test Results panel when tests fail to compile and the user has `testing.automaticallyOpenTestResults` set to `openOnTestFailure` ([#2035](https://github.com/swiftlang/vscode-swift/pull/2035))
- Added missing icon for `macro` targets in the Project Panel ([#2043](https://github.com/swiftlang/vscode-swift/pull/2043))

## 2.14.3 - 2025-12-15

### Fixed

- Fix extension failing to find `lldb-dap` when `swift.path` points at an Xcode toolchain ([#1998](https://github.com/swiftlang/vscode-swift/pull/1998))
- Omit `--scratch-path` when enumerating plugins with `swift package plugin --list` ([#1996](https://github.com/swiftlang/vscode-swift/pull/1996))

## 2.14.2 - 2025-12-07

### Fixed

- Fix extension failing to activate when Swiftly was installed via Homebrew ([#1975](https://github.com/swiftlang/vscode-swift/pull/1975))
- Fix running `swift package` commands with `swift.disableSwiftPackageManagerIntegration` enabled ([#1969](https://github.com/swiftlang/vscode-swift/pull/1969))
- Fixed an issue where `lldb-dap` could not be found in Command Line Tools toolchains ([#1936](https://github.com/swiftlang/vscode-swift/pull/1936))

## 2.14.1 - 2025-11-20

### Fixed

- Suggest "Open Documentation" when toolchain not found ([#1939](https://github.com/swiftlang/vscode-swift/pull/1939))
- Make sure all folder operation listeners get past folder add events ([#1945](https://github.com/swiftlang/vscode-swift/pull/1945))

## 2.14.0 - 2025-11-11

### Added

- Syntax highlighting for `*.swift.gyb` files ([#1515](https://github.com/swiftlang/vscode-swift/pull/1515))
- Activate the extension if a workspace folder contains a `.bsp` folder ([#1865](https://github.com/swiftlang/vscode-swift/pull/1865))

### Fixed

- Fixed an issue where the activation of the extension was held up while waiting on the debug configuration to update ([#1914](https://github.com/swiftlang/vscode-swift/pull/1914))

## 2.12.0 - 2025-10-29

### Added

- Swiftly toolchain installation support with commands to install stable and snapshot releases, progress tracking, and secure post-install script handling ([#1780](https://github.com/swiftlang/vscode-swift/pull/1780))
- Prompt to restart `SourceKit-LSP` after changing `.sourcekit-lsp/config.json` files ([#1744](https://github.com/swiftlang/vscode-swift/issues/1744))
- Prompt to cancel and replace the active test run if one is in flight ([#1774](https://github.com/swiftlang/vscode-swift/pull/1774))
- A walkthrough for first time extension users ([#1560](https://github.com/swiftlang/vscode-swift/issues/1560))
- Allow `swift.backgroundCompilation` setting to accept an object where enabling the `useDefaultTask` property will run the default build task, and the `release` property will run the `release` variant of the Build All task ([#1857](https://github.com/swiftlang/vscode-swift/pull/1857))
- Added new `target` and `configuration` properties to `swift` launch configurations that can be used instead of `program` for SwiftPM based projects ([#1890](https://github.com/swiftlang/vscode-swift/pull/1890))

### Fixed

- Don't start debugging XCTest cases if the swift-testing debug session was stopped ([#1797](https://github.com/swiftlang/vscode-swift/pull/1797))
- Improve error handling when the swift path is misconfigured ([#1801](https://github.com/swiftlang/vscode-swift/pull/1801))
- Fix an error when performing "Run/Debug Tests Multiple Times" on Linux ([#1824](https://github.com/swiftlang/vscode-swift/pull/1824))
- Fix the `> Swift: Run Swift Script` command not running unless a Swift Package folder is open ([#1832](https://github.com/swiftlang/vscode-swift/pull/1832))
- Fix the SourceKit-LSP diagnostics reported progress ([#1799](https://github.com/swiftlang/vscode-swift/pull/1799))
- Omit incompatible `additionalTestArgs` when building tests for debugging ([#1864](https://github.com/swiftlang/vscode-swift/pull/1864))

## 2.11.20250806 - 2025-08-06

### Added

- New `swift.createTasksForLibraryProducts` setting that when enabled causes the extension to automatically create and provide tasks for library products ([#1741](https://github.com/swiftlang/vscode-swift/pull/1741))
- New `swift.outputChannelLogLevel` setting to control the verbosity of the `Swift` output channel ([#1746](https://github.com/swiftlang/vscode-swift/pull/1746))
- New `swift.debugTestsMultipleTimes` and `swift.debugTestsUntilFailure` commands for debugging tests over multiple runs ([#1763](https://github.com/swiftlang/vscode-swift/pull/1763))
- Optionally include LLDB DAP logs in the Swift diagnostics bundle ([#1768](https://github.com/swiftlang/vscode-swift/pull/1758))

### Changed

- Added log levels and improved Swift extension logging so a logfile is produced in addition to logging messages to the existing `Swift` output channel. Deprecated the `swift.diagnostics` setting in favour of the new `swift.outputChannelLogLevel` setting ([#1746](https://github.com/swiftlang/vscode-swift/pull/1746))

## 2.10.0 - 2025-07-28

### Added

- Added Swiftly toolchain management support `.swift-version` files, and integration with the toolchain selection UI ([#1717](https://github.com/swiftlang/vscode-swift/pull/1717))
- Added code lenses to run suites/tests, configurable with the `swift.showTestCodeLenses` setting ([#1698](https://github.com/swiftlang/vscode-swift/pull/1698))
- New `swift.excludePathsFromActivation` setting to ignore specified sub-folders from being activated as projects ([#1693](https://github.com/swiftlang/vscode-swift/pull/1693))
- New `swift.recordTestDuration` setting to disable capturing test durations, which can improve performance of heavy test runs ([#1745](https://github.com/swiftlang/vscode-swift/pull/1745))
- Add a `Generate SourceKit-LSP Configuration` command that creates the configuration file with versioned schema pre-populated ([#1726](https://github.com/swiftlang/vscode-swift/pull/1716))

### Fixed

- `Run multiple times...` and `Run until failure...` will now work when multiple tests are selected ([#1724](https://github.com/swiftlang/vscode-swift/pull/1724))
- Provide the Swift environment variables when resolving a `swift-plugin` task ([#1727](https://github.com/swiftlang/vscode-swift/pull/1727))
- Optimized test explorer for test runs with many test cases ([#1734](https://github.com/swiftlang/vscode-swift/pull/1734))

## 2.8.0 - 2025-07-14

### Added

- Add clickable toolchain selection to Swift version status bar item ([#1674](https://github.com/swiftlang/vscode-swift/pull/1674))
- Add macOS support for Swiftly toolchain management ([#1673](https://github.com/swiftlang/vscode-swift/pull/1673))
- Show revision hash or local/editing keyword in project panel dependency descriptions ([#1667](https://github.com/swiftlang/vscode-swift/pull/1667))
- Show files generated by build plugins under Target in Project Panel ([#1592](https://github.com/swiftlang/vscode-swift/pull/1592))
- Added `scope` to extension settings ([#1629](https://github.com/swiftlang/vscode-swift/pull/1629))

### Fixed

- Fix test explorer tests not updating on document modification ([#1663](https://github.com/swiftlang/vscode-swift/pull/1663))
- Fix improper parenting of tests w/ identical names in explorer ([#1664](https://github.com/swiftlang/vscode-swift/pull/1664))
- Ensure document symbols are provided for folders in multi-root workspaces ([#1668](https://github.com/swiftlang/vscode-swift/pull/1668))
- Fix comment regex not handling params/types/fn names containing `func` ([#1697](https://github.com/swiftlang/vscode-swift/pull/1697))
- Prepend `/// ` when continuing documentation comments on a new line ([#1703](https://github.com/swiftlang/vscode-swift/pull/1703))
- Respect `files.exclude` setting values set to `false` ([#1696](https://github.com/swiftlang/vscode-swift/pull/1696))

## 2.6.1 - 2025-06-27

### Fixed

- Cleanup Swift diagnostics when the source file is moved or deleted ([#1653](https://github.com/swiftlang/vscode-swift/pull/1653))
- Make sure newline starts with `///` when splitting doc comment ([#1651](https://github.com/swiftlang/vscode-swift/pull/1651))
- Capture diagnostics with `Swift: Capture Diagnostic Bundle` to a .zip file ([#1656](https://github.com/swiftlang/vscode-swift/pull/1656))
- Prevent continuous "package resolve" cycles ([#1654](https://github.com/swiftlang/vscode-swift/pull/1654))
- Fix error when running `Reset Package Dependencies` command from the Project view ([#1661](https://github.com/swiftlang/vscode-swift/pull/1661))
- Mark tests as skipped when a compilation error preempts a test run ([#1659](https://github.com/swiftlang/vscode-swift/pull/1659))

## 2.6.0 - 2025-06-26

### Added

- Support for [multi-root .code-workspace](https://code.visualstudio.com/docs/editing/workspaces/multi-root-workspaces) workspaces ([#1566](https://github.com/swiftlang/vscode-swift/pull/1566))
- Notify user if the `xcode-select`ed Xcode doesn't match setting ([#1563](https://github.com/swiftlang/vscode-swift/pull/1563))

### Fixed

- Do not show non-"swift" tasks in the project panel ([#1620](https://github.com/swiftlang/vscode-swift/pull/1620))
- Make sure activation does not fail when `swift.path` is `null` ([#1616](https://github.com/swiftlang/vscode-swift/pull/1616))
- Fix `Swift: Reset Package Dependencies` command on Windows ([#1614](https://github.com/swiftlang/vscode-swift/pull/1614))
- Activate extension when a .swift source file exists in a subfolder ([#1635](https://github.com/swiftlang/vscode-swift/pull/1635))
- Resolve Swiftly toolchain path ([#1632](https://github.com/swiftlang/vscode-swift/pull/1632))
- Fix diagnostic parsing when the file has a space in it ([#1633](https://github.com/swiftlang/vscode-swift/pull/1633))
- Hide files excluded with files.exclude from Project Panel ([#1626](https://github.com/swiftlang/vscode-swift/pull/1626))

## 2.4.0 - 2025-06-11

### Added

- Add command to generate launch configurations ([#1577](https://github.com/swiftlang/vscode-swift/pull/1577))

### Fixed

- Break immediately when cancelling a multiple test run ([#1589](https://github.com/swiftlang/vscode-swift/pull/1589))
- Fix timing issues introduced by new version of Node.js ([#1576](https://github.com/swiftlang/vscode-swift/pull/1576))
- Fix issues with splitting output lines on Windows ([#1570](https://github.com/swiftlang/vscode-swift/pull/1570))
- Better handle status updates for build tasks ([#1539](https://github.com/swiftlang/vscode-swift/pull/1539))
- Allow platform selection in remote SSH sessions ([#1567](https://github.com/swiftlang/vscode-swift/pull/1567))
- Don't colorize swift testing issue messages ([#1543](https://github.com/swiftlang/vscode-swift/pull/1543))
- Poll for updated tasks in project panel ([#1516](https://github.com/swiftlang/vscode-swift/pull/1516))
- Support finding compile_commands.json in non root project directories ([#1484](https://github.com/swiftlang/vscode-swift/pull/1484))
- Support different toolchains per folder ([#1478](https://github.com/swiftlang/vscode-swift/pull/1478))
- Disable clicking on links in Live Preview ([#1518](https://github.com/swiftlang/vscode-swift/pull/1518))
- Avoid blocking folder addition on package loading ([#1422](https://github.com/swiftlang/vscode-swift/pull/1422))
- Increase the size of child_process buffers ([#1506](https://github.com/swiftlang/vscode-swift/pull/1506))
- Fix handling of malformed educational notes links ([#1607](https://github.com/swiftlang/vscode-swift/pull/1607))

## 2.2.0 - 2025-04-07

### Added

- Convert the Dependencies View into the Project Panel to view all aspects of your Swift project ([#1382](https://github.com/swiftlang/vscode-swift/pull/1382))
- Use the LLDB DAP extension to debug when using a Swift 6 toolchain ([#1384](https://github.com/swiftlang/vscode-swift/pull/1384))
- Added run and debug buttons to Swift editors ([#1378](https://github.com/swiftlang/vscode-swift/pull/1378))
- Educational notes from compiler diagnostics can be viewed directly in VS Code ([#1423](https://github.com/swiftlang/vscode-swift/pull/1423))
- Swift settings now support variable substitutions ([#1439](https://github.com/swiftlang/vscode-swift/pull/1439))
- SwiftPM plugin tasks are now configurable via settings ([#1409](https://github.com/swiftlang/vscode-swift/pull/1409))
- Added the `swift.scriptSwiftLanguageVersion` setting to choose Swift language mode when running scripts (thanks @louisunlimited) ([#1476](https://github.com/swiftlang/vscode-swift/pull/1476))

### Fixed

- Prevent duplicate reload extension notifications from appearing ([#1473](https://github.com/swiftlang/vscode-swift/pull/1473))
- Actual and Expected values are shown in the right order on test failure ([#1444](https://github.com/swiftlang/vscode-swift/issues/1444))
- Correctly set the `DEVELOPER_DIR` environment variable when selecting between two Xcode installs ([#1433](https://github.com/swiftlang/vscode-swift/pull/1433))
- Prompt to reload the extension when swiftEnvironmentVariables is changed ([#1430](https://github.com/swiftlang/vscode-swift/pull/1430))
- Search for Swift packages in sub-folders of the workspace ([#1425](https://github.com/swiftlang/vscode-swift/pull/1425))
- Fix missing test result output on Linux when using print ([#1401](https://github.com/swiftlang/vscode-swift/pull/1401))
- Stop all actively running tests when stop button is pressed ([#1391](https://github.com/swiftlang/vscode-swift/pull/1391))
- Properly set `--swift-sdk` when using `Swift: Select Target Platform` on Swift 6.1 ([#1390](https://github.com/swiftlang/vscode-swift/pull/1390))

## 2.0.2 - 2025-02-20

### Fixed

- Fix debugging of Swift tests when using Xcode 16.1 Beta ([#1396](https://github.com/swiftlang/vscode-swift/pull/1396))

## 2.0.1 - 2025-02-10

Rename the `displayName` of the extension back to `Swift` now that the old `sswg` extension has been renamed to `Swift (Deprecated)`.

### Added

- Add a new setting (`swift.packageArguments`) to provide arguments to swift commands that can resolve packages ([#1342](https://github.com/swiftlang/vscode-swift/pull/1342))
- Add VS Code iconography to the Run and Debug code lenses ([#1347](https://github.com/swiftlang/vscode-swift/pull/1347))

## 2.0.0 - 2025-02-09

The Swift extension for VS Code has moved to the [official swiftlang organization in the VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=swiftlang.swift-vscode)!
The new extension id is `swiftlang.swift-vscode`.

### Added

- Permissions for plugin tasks can now be configured with the `swift.pluginPermissions` setting ([#1297](https://github.com/swiftlang/vscode-swift/pull/1297))
- Add support for the `--swift-sdk` SwiftPM option ([#1191](https://github.com/swiftlang/vscode-swift/pull/1191))
- Improve documentation around disabling SourceKit-LSP as to what features it will impact ([#1308](https://github.com/swiftlang/vscode-swift/pull/1308))
- The extension will now detect when xcode-select has been used to select a different Xcode toolchain on macOS ([#1244](https://github.com/swiftlang/vscode-swift/pull/1244))
- Builds will now show a `Preparing` notification when launched before progress is available ([#1323](https://github.com/swiftlang/vscode-swift/pull/1323))

### Fixed

- Dependencies downloaded from a registry will now display properly in the dependencies view ([#1311](https://github.com/swiftlang/vscode-swift/pull/1311))

## 1.11.4 - 2024-12-06

### Added

- Activate extension when `compile_flags.txt` or `buildServer.json` is present ([#1240](https://github.com/swiftlang/vscode-swift/pull/1240))
- Add `"auto"` mode to sourcekit-lsp `backgroundIndexing` setting ([#1232](https://github.com/swiftlang/vscode-swift/pull/1232))

### Fixed

- Fix location for diagnostics generated from macros via `swiftc` ([#1234](https://github.com/swiftlang/vscode-swift/pull/1234))
- Fixed inability to `Debug Test` on test targets in Test Explorer ([#1209](https://github.com/swiftlang/vscode-swift/pull/1209))
- Fixed bug that could cause all tests to run when only some tests were requested ([#1186](https://github.com/swiftlang/vscode-swift/pull/1186))
- Fix test runs not being able to be cancelled in some situations ([#1153](https://github.com/swiftlang/vscode-swift/pull/1153))

## 1.11.3 - 2024-09-23

### Fixed

- XCTest output is not recorded when using CodeLLDB ([#1100](https://github.com/swiftlang/vscode-swift/pull/1100))
- Only add line terminator to selector when not debugging tests ([#1097](https://github.com/swiftlang/vscode-swift/pull/1097))
- Warn instead of error on missing test framework version on Windows ([#1098](https://github.com/swiftlang/vscode-swift/pull/1098))

## 1.11.2 - 2024-09-23

### Fixed

- Fixed several debugging issues on Windows ([#1083](https://github.com/swiftlang/vscode-swift/pull/1083))
- Correct filtering of test names that share a common prefix ([#1086](https://github.com/swiftlang/vscode-swift/pull/1086))
- Prevent truncation of diagnostic messages on Windows ([#1082](https://github.com/swiftlang/vscode-swift/pull/1082))
- Provide diagnostics for C/C++ source ([#1062](https://github.com/swiftlang/vscode-swift/pull/1062))

## 1.11.1 - 2024-09-17

### Fixed

- Fix extension activation when running with latest VS Code insiders build ([#1073](https://github.com/swiftlang/vscode-swift/pull/1073))
- Make LLDB launch configurations platform agnostic ([#1024](https://github.com/swiftlang/vscode-swift/pull/1024))
- Prevent race condition when printing test output from swift-testing ([#1058](https://github.com/swiftlang/vscode-swift/pull/1058))

## 1.11.0 - 2024-08-28

### Added

- Added New Swift File command ([#1018](https://github.com/swiftlang/vscode-swift/pull/1018))
- Added the `swift.sourcekit-lsp.backgroundIndexing` setting to enable experimental background indexing in SourceKit-LSP with Swift 6 ([#992](https://github.com/swiftlang/vscode-swift/issues/992))
- Added the `swift.additionalTestArguments` setting to add arguments to `swift test` and `swift build --build-tests` commands used when building and running tests within VS Code ([#1020](https://github.com/swiftlang/vscode-swift/pull/1020))
- Run tests multiple times by right clicking them in the Test Explorer > Run Multiple Times ([#1009](https://github.com/swiftlang/vscode-swift/pull/1009))
- Run tests until a failure (or a maximum number) by right clicking them in the Test Explorer > Run Until Failure ([#1009](https://github.com/swiftlang/vscode-swift/pull/1009))

### Changed

- Comments preceding a failing [swift-testing](https://github.com/swiftlang/swift-testing) expectations are included in the test output to match command line behavior ([#1025](https://github.com/swiftlang/vscode-swift/pull/1025))

### Fixed

- Properly forward exit code if a task is terminated by the user with CTRL/CMD+C ([#1006](https://github.com/swiftlang/vscode-swift/pull/1006))
- Update path of `lldb-dap` on Darwin ([#1008](https://github.com/swiftlang/vscode-swift/pull/1008))
- Mark XCTest suites as passed/failed immediately on suite completion ([#1031](https://github.com/swiftlang/vscode-swift/pull/1031))
- swift-testing tags on suites should be inherited by child suites and tests ([#1015](https://github.com/swiftlang/vscode-swift/pull/1015))
- More reliably detect if the test binary is a unified [swift-testing](https://github.com/swiftlang/swift-testing) + XCTest binary ([#1004](https://github.com/swiftlang/vscode-swift/pull/1004))

## 1.10.7 - 2024-08-08

### Changed

- Support the new unified testing binary format released with Xcode 16 Beta 5
- Improved error reporting when SourceKit-LSP fails to start

### Fixed

- When debugging XCTests on linux/windows the list of tests provided to XCTest should be comma separated

## 1.10.6 - 2024-07-21

### Fixed

- Setting of Path when debugging tests to find XCTest.dll on Windows

## 1.10.5 - 2024-07-19

### Added

- Re-index project command.

### Changed

- Add setting to exclude files/directories from code coverage results
- Updated and refined settings descriptions
- Added "throws" section to doc comment template

### Fixed

- Use correct XCTest path when debugging Windows.

## 1.10.4 - 2024-07-08

### Added

- `Swift` terminal profile
- Set Swift environment variables in the integrated terminal

### Fixed

- Parameterized `swift-testing` tests inherit tags
- Updated the Swiftly URL
- Fix duplicate symbol linker error when building Windows tests with coverage
- Update `DEVELOPER_DIR` for macOS toolchain selection

## 1.10.3 - 2024-06-24

### Added

- Issue diagnosis command `swift: Capture VS Code Swift Diagnostic Bundle`

### Fixed

- No longer show XCTest failures under Problems view
- Fix an issue where stale diagnostics were not being removed

## 1.10.2 - 2024-06-18

### Added

- Release test run profiles.
- Allow SourceKit-LSP to write to multiple output channels.
- Warn users about lack of symlink privileges on Windows

### Changed

- Renamed `swift-latest` to `Latest Installed Toolchain` in toolchain selection dialog.
- Improved LSP configuration change notification.
- Improved toolchain error message when swift.path exists in settings.

### Fixed

- Removed stale swiftc diagnostics when loading sourcekit-lsp diagnostics.
- Only create fifo pipe when running swift-testing tests.
- Always register the swift-lldb debug adapter provider.
- Use proper lldb path on Windows.

## 1.10.1 - 2024-06-10

### Fixed

- Fix XCTest argument format when debugging multiple tests
- Add user defined and optional sanitizer/diagnostics arguments to test builds
- Silence Terminal on test runs

## 1.10.0 - 2024-06-07

### Added

- Support for swift-testing.
- Toolchain selection command `swift: Select Toolchain...`.
- Create new Swift project command `swift: Create New Project...`.
- Use custom LSP requests for test discovery.
- Support for recording multiple issues per test.
- Code snippets for common actions, like creating tests, availability conditions, option sets.
- CustomExecution for swift tasks.
- UI showing Swift build status

### Changed

- Replace test coverage support with native VSCode coverage APIs.
- Merge SourceKit-LSP diagnostics with diagnostics from Swift compiler.
- Removed `swift.problemMatchCompileErrors` as it is no longer needed.
- Deprecate `swift.sourcekit-lsp.serverPath` setting.
- Only disable build tasks, while other tasks are running, in Swift versions earlier than 6. As Swift 6 manages access to `.build` folder.

### Other

- Removed CI for Swift 5.4/5.5

## 1.9.0 - 2024-04-15

### Added

- Running tests in parallel. It is available from the drop-down next to the run button at the top of the TestExplorer. It is not available while debugging and parsing of XCT failure messages does not work prior to Swift 6.

### Changed

- If using Swift 5.10 allow for InlayHint text edits.
- If using Swift 6 name of debug adapter has changed from `lldb-vscode` to `lldb-dap`.

### Fixed

- Don't check if line above is a comment if you are on line 0 in comment completion code.

## 1.8.1 - 2024-03-06

### Fixed

- Loading of package dependencies for Swift 5.10 packages.

## 1.8.0 - 2024-02-21

### Added

- Platform specific settings in the swift task definition.
- Environment variables to set while running a swift task.
- Setting to disable all Swift Package Manager integrations.
- Activate extension when debugging.
- Watch for changes to swift files in test targets and flag 'test discovery is required' if a file changes or is deleted.

### Changed

- Expand `~` in swift file path setting to home directory.
- Don't create test explorer if project has no tests.
- Only run test discovery after a build all task.

### Fixed
- Parsing of test output while debugging tests.

## 1.7.2 - 2024-01-03

### Added

- Setting to control action after a build error: focus on problems pane, focus on terminal or do nothing.

### Changed

- Don't force show test pane when testing starts. Let `Testing: Open Testing` define when test pane should open.

### Fixed

- Setup of URI on readonly document viewer. This fixes jump to symbol in a swiftinterface on Windows

## 1.7.1 - 2023-12-02

### Added

- Task queue operation to spawn a process and parse its output. Using this ensures a build task does not run at the same time.
- Use spawn process task queue operation in test discovery and unedit of modules.

### Changed

- Don't wait for SwiftPM plugin listing to finish before allowing build and run.
- If auto-resolve is disabled then also disable the initial test discovery as this can cause a resolve

### Fixed
- Finding swift executable on non-english installs of Linux

## 1.7.0 - 2023-10-25

Merge debug adapter changes from v1.6.x prerelease builds into main release.

### Changed

- Consolidate common debug configurations when building debug configurations.

### Fixed

- Fix version comparisons for Swift versions 5.10 or greater.
- Increase the size of stdout available to `llvm-cov` process. This fixes displaying test coverage for larger projects.
- Build product instead of target when compiling Swift Snippets. This fixes running of Snippets on macOS.

## 1.6.1 - 2023-10-04 (Toolchain debug adapter preview)

### Added

- Command `swift.attachDebugger` to attach debugger to process

### Fixed

- Path construction on Windows in `launch.json`

## 1.6.0 - 2023-08-31 (Toolchain debug adapter preview)

### Added

- Support for using debug adapter included in Swift toolchain instead of CodeLLDB extension. Currently this is only available in the Windows toolchain. Setting for this is disabled by default.

## 1.5.2 - 2023-09-21

### Fixed

- Toolchain setup for installs that don't include a `usr` folder.

## 1.5.1 - 2023-08-30

### Added

- Support for automatic search of sub-folders for Swift packages. Defaulted to off.
- Debug adapter tracker to catch logging to stdout and stderr. Test output is now visible while debugging tests.

### Fixed

- Removal of workspace folders, now removes all packages associated with the workspace not just the one at the root of the folder.
- Custom Swift path on Windows.
- Fixed adding of packages in sub-folders twice at startup.

## 1.5.0 - 2023-08-18

### Added

- Run/Debug commands that will run/debug executable associated with current active file.
- Run/Debug context menu entries for files that have an associated executable.

### Changes

- **Breaking Change**: SourceKit-LSP configuration settings have been renamed to include a `swift.` prefix to avoid clashes with the original SourceKit-LSP extension.
- If background compilation is enabled, then run build as startup.
- Removed `Run Script` context menu entry when editing a file that is part of a Package.
- Use `tasks.json` default build task, if setup, for Test explorer and background compilation.
- Only use custom macOS test debug configuration, which was added to fix an issue in Swift 5.6, when using Swift 5.6.

### Fixed

- If LSP server shutdown times out, still restart the server.
- Fix version check for versions of Swift prior to 5.4.

## 1.4.0 - 2023-07-05

### Added

- Add sanitizer build setting
- Build tasks are not available while other tasks are running on the package
- Add read-only document provider for swiftinterface files in preparation for go to definition for stdlib/framework symbols.

### Changed

- Add supported language configuration setting to replace Support C/C++ setting
- deprecate Support C/C++ setting
- Remove a number of unnecessary build arguments for Windows when using Swift 5.9 or later
- Configure vscode-lldb to use native expressions

### Fixed

- Require a reload when using the select Xcode developer directory command
- Reporting of errors returned by the compiler without a column number

## 1.3.0 - 2023-05-03

### Added

- Flag to Swift tasks and Swift command plugin tasks that delays queued tasks (eg resolve, update) while task is running. Build tasks have this set to true by default.
- Default settings for popular Swift command plugins (Docc, lambda, SwiftFormat).

### Changed

- Class TestItems status is updated once all the tests inside have completed, instead of once test run has completed.
- Use `--scratch-path` argument instead of `--build-path` when running on Swift 5.8 or later.

## 1.2.1 - 2023-04-13

### Changed

- Run the test executable directly when running tests instead of via `swift test`.

### Fixed

- Ensure we catch errors when decoding `Info.plist` on Windows.
- Halt `xctest` process if testing is cancelled.

## 1.2.0 - 2023-03-22

### Added

- Accessibilty info to UI elements.
- `sourceLanguage` element to generated launch configurations.
- Option to disable SourceKit-LSP.

### Changed

- Availability of `Run Swift Plugin` command is based off all SwiftPM projects in the workspace, not just the active one.

### Fixed

- Only display link to Package.swift if it exists.

## 1.1.0 - 2023-02-21

### Added

- In-editor display of test coverage results.
- Status Item showing test coverage percentage for current file. Can also be used to toggle display of results.
- Command `Insert Function Comment` that will add function documentation comment.
- Option to disable LSP functionality for C/C++ files. Defaults to disable if C/C++ extension is active.

### Changed

- Clicking on task status item will show terminal output for task.
- Tasks are run using `ProcessExecution` instead of `ShellExecution`.
- When SourceKit-LSP crashes multiple times, display a dialog asking if the user wants to restart it.

### Fixed

- Added workaround for bug in VS Code where starting two similar tasks at the same time would only start one of the tasks.
- Don't parse functions inside parenthesis when constructing function comment headers.

## 1.0.0 - 2023-01-19

### Added

- Command to restart SourceKit-LSP server.
- Test Coverage Report, shown after test coverage has run. Also added command to show reports from previous text coverage runs.

### Fixed

- Setting of error in Test Explorer when test crashes.
- Skip second attempt at building tests when running tests.
- Parsing of test output when line is split across two text buffers.
- Parsing of skipped tests on Linux.

## 0.10.0 - 2023-01-04

### Added

- Support for CMake projects. Initiates extension based off existence of compile_commands.json file.
- `Run command plugin` command. Brings up list of available command plugins with options to edit their parameters.
- TestExplorer run profile to generate Code Coverage lcov files.

### Changed

- Reorder command plugin loading to run after package resolve when loading package.
- Relax rules for test names. Old style linux tests can include spaces, commas in their names.
- Cleaned up XCTest output parsing to reduce duplicated code.
- Update node modules mocha and qs.

### Fixed

- Parsing of multiline error messages in XCTest. Although there are occasions where this will consider too many lines as error output.
- Losing of test item location after building package.
- Finding swift.exe if swift.path is a symbolic link.

## 0.9.0 - 2022-11-01

### Added

- Show error message when extension activation fails.
- `allowWriteToPackageDirectory` option to plugin tasks.

### Changed

- Settings scope for a number of settings so they can be set per workspace folder. Ensure the workspace folder setting is being used. Reverted for a number of settings where per workspace folder setting was not possible.
- Check file type before running Background compilation.

### Fixed

- Ordering of menu entries in Swift context menu.
- Display of package dependencies where package name is different from package identity.
- Ensure we don't add folders twice at startup.

## 0.8.2 - 2022-09-27

### Added

- Setting to disable automatic swift package resolve

### Fixed

- Swift package identity should be case-insensitive
- Reduce command line length when running tests to ensure they run on Windows

## 0.8.1 - 2022-09-09

### Fixed

- Swift submenu is not available when editing non-Swift files
- Correctly indicate the default Xcode installation in Xcode toolchain menu
- Don't attempt to build tests when compiling for iOS, tvOS or watchOS as they don't compile

## 0.8.0 - 2022-09-06

### Added

- Support for Swift Snippets (requires Swift 5.7). Two new commands have been added `Run Swift Snippet` and `Debug Swift Snippet`.
- Sub menu to text editor right click menu. Includes commands not accessible elsewhere `Run Swift Script`, Snippet commands and `Clean Build`.
- macOS: Command to choose between macOS, iOS, tvOS and watchOS targets. Switching to a non macOS target will give you symbol completion for that target, but building your package will have undefined results.
- macOS: Command to choose between Swift toolchains from all versions of Xcode installed on your system.

### Changed

- When working out project dependencies traverse local dependencies to get full dependency chain
- Changed settings scope for a number of settings so they can be set per workspace folder
- Store hash of `Package.resolved` to compare with new `Package.resolved` whenever it has been updated, to ensure it has actually changed before running `swift package resolve`.

### Fixed

- Remove `runPlugin` command stub as it does nothing
- Get correct path for Swift when installed on Linux with `swiftenv`

## 0.7.0 - 2022-08-09

### Added

- Support multiple workspace feature of SourceKit-LSP that comes with Swift 5.7.
- Tasks for SwiftPM plugins.

### Changed

- When running with Swift 5.7 or later, migrate to using official implementation of Inlay Hints.
- Cleanup Swift Task implementation, remove `command` property as it is always `swift`.
- Show "no tests" message instead of an error message in Test Explorer when a package has no tests.

### Fixed

- Finding the Swift executable on non-English Linux systems.
- Setting path to executable in `launch.json` when package is in a sub-folder of the workspace.
- Setting focus package at startup when the workspace only has one package.
- Crash while getting Swift version from versions 5.3 or earlier of Swift.
- Local packages not showing in Package Dependency View with Swift 5.6 or later.

## 0.6.0 - 2022-06-20

### Added

- Queue Swift tasks, where we can, to ensure we don't have multiple `swift` processes running on the same package at the same time.
- Configuration setting `buildPath` to set a custom build folder.
- The Test Explorer now displays additional states: test enqueued, test running and test errored.

### Changed

- Upgrade to VS Code LanguageClient v8

### Fixed

- Increased stdio buffer sizes when running tests to reduce the chance of the process crashing because it ran out of buffer space.

## 0.5.3 - 2022-05-26

### Fixed

- Don't run background compilation when saving `Package.swift` as it clashes with the resolve that runs at the same time.
- Startup of SourceKit-LSP for single swift files in the root of a workspace.
- SourceKit-LSP server crash when opening a file that contains a space.

## 0.5.2 - 2022-05-17

### Added

- Advance Setting: Swift environment variables. These are environment variables to pass to Swift operations.

### Fixed

- Setup of Swift LLDB on Linux.
- If Swift LLDB on Windows setup fails, then fail silently. This indicates the Swift version of LLDB has issues (as is the case in Swift < 5.7) and should not be used.
- Pass flags used in Swift build to SourceKit-LSP to avoid unnecessary project rebuilds.

## 0.5.1 - 2022-05-10

### Added

- Improve error messaging when extension fails to start.
- Error message for when LLDB setup fails.


### Fixed

- Running non-Swift LLDB on Windows
## 0.5.0 - 2022-05-02

Version 0.5.0 of vscode-swift now requires v1.65.0 of Visual Studio Code

### Added

- Language status item to bottom bar. Pressing `{}` next to `Swift` label will display current swift version and a link to the `Package.swift` for the currently open project.
- Experimental background compilation option. Whenever you save a file it will instigate a build task. This is currently defaulted to off.
- Setting to set environment variables while running tests.
- Setting to output more detailed diagnostics to Swift output pane.
- Setting to set SDK folder (supporting custom SDKs).
- Setting to set additional runtime path (supporting non-standard installation on Windows).
- More informative error messaging when Swift Package fails to load.

### Changed

- Inlay hints (annotations indicating inferred types) now use the standard Visual Studio Code renderer.
- Inlay hints are enabled by default.
- Use Language client middleware to catch Document Symbol requests and use the results to update test list in TestExplorer.
- Don't send unfocus events when opening non-file based view. Means current project stays in focus and project dependencies view won't disappear.
- If user has created a custom version of a build task in `tasks.json` then use that when building for tests, or running background compilation.
- Split settings into sections. Add SourceKit-LSP and Advanced sections.
- When updating launch.json configurations, show one dialog for each project instead of for each configuration.
- Windows: Removed dependency on `DEVELOPER_DIR` environment variable. Use `SDKROOT` instead.
- Windows: Support Swift 5.7 file structure when finding XCTest.

### Fixed

- Tasks setup in `tasks.json` use the correct version of swift.
- Restarting the LSP server after changing the `serverPath` setting actually uses new setting.
- Windows: Test Explorer messaging when nothing is built.
- Windows: Launching of tests
- Windows: Use Swift LLDB to improve debugging experience.
- CentOS7: Fix the code finding `swift`.

### Removed

- `SourceKit-LSP: Toolchain Path` setting. You can set this using the `Swift: Path` setting.

## 0.4.3 - 2022-04-05

### Fixed

- Reduce chance of LSP server restart during initialization

## 0.4.2 - 2022-04-04

### Changed

- Build operations triggered by TestExplorer can be cancelled by TestExplorer.

### Fixed

- Centralize task tracking to fix issues with missing task completions.
- Issue with LSP server not starting on Linux.

## 0.4.1 - 2022-03-28

### Added

- Store XCTest class locations in related TestItem. This will augment source code with an icon to run all the tests in a class.
- Cancellation support for tests. When you cancel a test the underlying process is halted (previously it was left running).
- Show Test Explorer output view as soon as testing starts.
- Option to enable/disable the auto-generation of launch.json configurations (default: on).
- Option to add compile errors to the problems view (default: on).

### Changed

- Run non-debug test sessions outside of debugger. Now a crash test will not suspend inside the debugger. Also we can stream test output to the test explorer view.
- Show skipped tests as skipped, instead of passed.

## 0.4.0 - 2022-03-22

### Added

- Test Explorer view: List, run and debug tests.
  - Test list is built when project is compiled.
  - Use LSP server to update test list when you save a file, also use these results to set location data for tests.
- Package dependency view includes project name in title.

### Changed

- The package dependency view is always visible if your project has a Package.swift regardless of whether it has any dependencies.
- Don't completely destroy the Language client when changing LSP server workspace folder.
- Conditionally add `--enable-test-discovery` based on Swift version and existence of `LinuxMain.swift`.

### Fixed

- Parsing no package error message from Swift 5.6.
- Leaving a temporary vscode-swift folder after every session. There is now one temp folder and files written into it are deleted as soon as they are no longer needed.
- Loading of Packages from Swift 5.6 projects

### Removed

- Automatic generation of launch target for running tests. This is no longer needed now we have the test explorer.

## 0.3.0 - 2022-02-22

### Added

- Function documentation comment completion. Type "///" on line above function to activate.
- Package dependency view has new right click menu. Menu entries include:
  - Use Local Version: Use local version of package dependency.
  - Add To Workspace: Add a locally edited dependency to your VS Code Workspace.
  - Revert To Original Version: Revert locally edited dependency to the version in the Package.swift.
  - View Repository: Open the repository web page for the dependency.
- Support for Swift packages that are in a sub-folder of your workspace.
- New command `Run Swift Script` which will run the currently open file as a Swift script.
- Support for building development version of package via `npm run dev-package`.

### Changed

- Build terminal window is cleared before a build
- When the Swift path or SourceKit-LSP path are changed the extension will restart to ensure the correct versions are used.

### Fixed
- Swift 5.6 will fix the issue of the LSP server not working with new files. If the Swift version is previous to 5.6 then the VS Code extension will restart the LSP server whenever a new file is added.
- The LSP server works on single Swift files outside of a Package.swift.
- Windows debug build options for generating dwarf debug output.

## 0.2.0 - 2022-01-20

### Added

- Build tasks for all folders in the workspace.
- Resolve and update commands which update current folder.
- Reset package and clean build commands.
- Restart language client in correct folder when moving between folders in the workspace.
- "sourcekit-lsp.serverPath" configuration option for path to sourcekit-lsp executable.
- Status item when loading packages.
- Resolve and reset package buttons to dependency view.
- Cache contents of Package.resolved for use across different systems.

### Changed

- Cleanup Language client code
- Package dependency view updates based on current folder

### Fixed

- Use correct workspace folder in launch.json program name

## 0.1.1 - 2021-12-27

### Fixed

- Configuring of CodeLLDB while running in a remote container

## 0.1.0 - 2021-12-24

### Added

- Automatically create build tasks based on the targets in a package.
- Show package dependencies in the Explorer.
- Package dependencies view has button to update package dependencies.
- Resolve dependencies when **Package.swift** or **Package.resolved** change.
- Integrated with the SourceKit-LSP server.
- Generate launch configurations for each executable and tests in **Package.swift**.
- "Swift" output channel providing a history of all actions.
- Status bar item for when resolve or update tasks are running.
- Bundle using ESBuild.
- Configuration parameter `path` to define where Swift executables are found.
- Configuration parameter `buildArguments` to add custom build arguments.
- Configure CodeLLDB to work with Swift.
