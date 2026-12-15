# Swift for Visual Studio Code

This extension adds language support for Swift to Visual Studio Code, providing a seamless experience for developing Swift applications on macOS, Linux and Windows. It brings editing, building, debugging, testing and documentation tools for Swift together in one place.

Full documentation for the extension is available on [docs.swift.org](https://docs.swift.org/latest/documentation/userdocs).

## Features

- **[Language features](https://docs.swift.org/latest/documentation/userdocs/language-features)**: code completion, jump to definition, find all references, symbol search, inline errors with fix-its, inlay hints and compiler educational notes, powered by [SourceKit-LSP](https://github.com/swiftlang/sourcekit-lsp). Also includes syntax highlighting for `.swift.gyb` and DocC `.tutorial` files.
- **[Automatic tasks](https://docs.swift.org/latest/documentation/userdocs/automatic-task-creation)**: build, run and clean tasks for every product in your package, plus tasks for [command plugins](https://docs.swift.org/latest/documentation/userdocs/settings#Command-Plugins).
- **[Project Panel](https://docs.swift.org/latest/documentation/userdocs/project-view)**: browse dependencies, targets, tasks, [snippets](https://docs.swift.org/latest/documentation/userdocs/commands#Snippets-and-Scripts) and playgrounds, and run them with one click.
- **[Debugging](https://docs.swift.org/latest/documentation/userdocs/debugging)**: launch configurations are generated automatically for [LLDB DAP](https://marketplace.visualstudio.com/items?itemName=llvm-vs-code-extensions.lldb-dap), and you can [attach to a running process](https://docs.swift.org/latest/documentation/userdocs/debugging#Attaching-to-a-Process).
- **[Testing](https://docs.swift.org/latest/documentation/userdocs/test-explorer)**: run and debug Swift Testing and XCTest tests from the Test Explorer or code lenses, collect [code coverage](https://docs.swift.org/latest/documentation/userdocs/test-explorer#Run-Tests-with-Coverage), and rerun tests multiple times or until they fail.
- **[Documentation live preview](https://docs.swift.org/latest/documentation/userdocs/docc-live-preview)**: preview DocC documentation side by side with your code as you write it.
- **[Toolchain management](https://docs.swift.org/latest/documentation/userdocs/supported-toolchains)**: switch between installed toolchains, install new ones with [swiftly](https://docs.swift.org/latest/documentation/userdocs/supported-toolchains#Swiftly-Support), and pick up `.swift-version` files automatically.
- **[Dev Containers](https://docs.swift.org/latest/documentation/userdocs/remote-dev)**: develop inside a container with the Swift toolchain and extension preconfigured.

See the [commands](https://docs.swift.org/latest/documentation/userdocs/commands) and [settings](https://docs.swift.org/latest/documentation/userdocs/settings) references for everything the extension can do.

## Getting started

1. [Install Swift](https://www.swift.org/install) on your machine.
2. [Install the Swift extension](https://docs.swift.org/latest/documentation/userdocs/installation) from the Visual Studio Code Marketplace or Open VSX. This also installs the LLDB DAP extension, which the Swift extension uses for debugging.
3. Open a folder that contains a `Package.swift` file, or run **Swift: Create New Project...** from the Command Palette.

The welcome walkthrough guides you through the main features the first time you install the extension. For a longer introduction, read the [getting started guide](https://www.swift.org/documentation/articles/getting-started-with-vscode-swift.html) on swift.org.

> **Note:** Most features of the extension only work with projects that build with Swift Package Manager. These projects have a `Package.swift` file in their root folder. Support for Xcode projects (`.xcodeproj`) is limited.

## Feature tour

### Creating new projects

<img src="assets/walkthrough/images/createNewProject.gif" width="700" alt="Creating a new Swift package from a template with the Create New Project command">

### Building and running executables

<img src="assets/walkthrough/images/runExecutable.gif" width="700" alt="Running a Swift executable from its Run code lens and from the Project Panel, and viewing its output in the Debug Console">

### Debugging executables

<img src="assets/walkthrough/images/debugExecutable.gif" width="700" alt="Stopping at a breakpoint in a Swift executable and inspecting variables in the debugger">

### Running tests

<img src="assets/walkthrough/images/runTests.gif" width="700" alt="Running Swift tests with code coverage from the Testing view, then viewing the results and the coverage of each file">

### Exploring packages in the Project Panel

<img src="assets/readme/projectPanel.gif" width="700" alt="Expanding the Dependencies, Targets, and Tasks sections of the Project Panel for a Swift package, including the version of each dependency">

### Previewing documentation

<img src="assets/walkthrough/images/previewDocumentation.gif" width="700" alt="Previewing a DocC article beside its source, and watching the preview update while editing the article">

## Documentation and feedback

The [user documentation](https://docs.swift.org/latest/documentation/userdocs) for this extension provides further details on installation, supported toolchains, features, commands, and settings.

To propose new features, you can post on the [swift.org forums](https://forums.swift.org) in the [VS Code Swift Extension category](https://forums.swift.org/c/development/vscode-swift-extension/81). If you run into something that doesn't work the way you'd expect, you can [file an issue in the GitHub repository](https://github.com/swiftlang/vscode-swift/issues/new).

## Extension API

The Swift extension exports a comprehensive API that can be used by other Visual Studio Code extensions. The API provides access to:

- **Swift Toolchains**: The active Swift toolchain both globally and on a per-project basis.
- **Swift Projects**: A list of all known Swift projects in the active workspace.
- **SPM Packages**: Swift Package Manager targets, products, dependencies, and plugins.

The API includes a version number that follows [semantic versioning](https://semver.org/) and is separate from the extension's version number. See [the contributing guide](CONTRIBUTING.md) for a more detailed explanation on when this version number is incremented.

### Using the API

To use the API in your extension you can download the [`src/SwiftExtensionApi.ts`](src/SwiftExtensionApi.ts) file from this repository to get proper TypeScript type definitions. It is recommended that you download the version from a tagged release as main is not guaranteed to remain stable.

Add the Swift extension to the `extensionDependencies` in your extension's `package.json`, so that it's always installed and activated before your extension:

```json
"extensionDependencies": ["swiftlang.swift-vscode"]
```

The extension initializes its workspace in the background after it activates. Use `waitForWorkspaceContext()` to wait for it to be ready. This method requires version 2.18.0 or later of the Swift extension.

Example usage:

```typescript
import * as vscode from 'vscode';
import { getSwiftExtensionApi } from './SwiftExtensionApi';

export async function activate(context: vscode.ExtensionContext) {
    // Get the Swift extension API
    const api = await getSwiftExtensionApi();

    // Wait for the Swift extension to finish loading the workspace
    const workspaceContext = await api.waitForWorkspaceContext();

    // Get the toolchain version
    const toolchain = workspaceContext.globalToolchain;
    console.log(`Using Swift ${toolchain.swiftVersion}`);

    // Listen for folder changes
    context.subscriptions.push(
        workspaceContext.onDidChangeFolders((event) => {
            console.log(`Folder operation: ${event.operation}`);
        })
    );

    // Access the in focus folder and its Swift package
    const currentFolder = workspaceContext.currentFolder;
    if (currentFolder) {
        const swiftPackage = currentFolder.swiftPackage;
        const targets = await swiftPackage.targets;
        console.log(`Found ${targets.length} targets`);
    }
}
```

## Contributing

The Swift for Visual Studio Code extension is maintained by the [Swift project](https://github.com/swiftlang/), and is based on an extension originally created by the [Swift Server Working Group](https://www.swift.org/sswg/).

Contributions, including code, tests, and documentation, are welcome. For more details, refer to [CONTRIBUTING.md](CONTRIBUTING.md). The Swift project uses a [Code of Conduct](https://swift.org/code-of-conduct/) to provide clarity on expectations for its members.
