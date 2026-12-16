//===----------------------------------------------------------------------===//
//
// This source file is part of the VS Code Swift open source project
//
// Copyright (c) 2025 the VS Code Swift project authors
// Licensed under Apache License v2.0
//
// See LICENSE.txt for license information
// See CONTRIBUTORS.txt for the list of VS Code Swift project authors
//
// SPDX-License-Identifier: Apache-2.0
//
//===----------------------------------------------------------------------===//
import * as fs from "fs/promises";
import * as vscode from "vscode";

import { ContextKeyManager, ContextKeys } from "./ContextKeyManager";
import { FolderContext } from "./FolderContext";
import { SwiftExtensionApi } from "./SwiftExtensionApi";
import { TestExplorer } from "./TestExplorer/TestExplorer";
import { FolderEvent, FolderOperation, WorkspaceContext } from "./WorkspaceContext";
import { Commands, registerCommands } from "./commands";
import { resolveFolderDependencies } from "./commands/dependencies/resolve";
import { registerSourceKitSchemaWatcher } from "./commands/generateSourcekitConfiguration";
import { handleMissingSwiftly } from "./commands/installSwiftly";
import { isSwiftInstalled } from "./commands/isSwiftInstalled";
import configuration from "./configuration";
import { registerDebugger } from "./debugger/debugAdapterFactory";
import { makeDebugConfigurations } from "./debugger/launch";
import { OutputChannelTransport } from "./logging/OutputChannelTransport";
import { SwiftLogger } from "./logging/SwiftLogger";
import { SwiftLoggerFactory } from "./logging/SwiftLoggerFactory";
import { PlaygroundProvider } from "./playgrounds/PlaygroundProvider";
import { SwiftEnvironmentVariablesManager, SwiftTerminalProfileProvider } from "./terminal";
import { SelectedXcodeWatcher } from "./toolchain/SelectedXcodeWatcher";
import { SwiftlyToolchainWatcher } from "./toolchain/SwiftlyToolchainWatcher";
import { Swiftly } from "./toolchain/swiftly";
import { SwiftToolchain } from "./toolchain/toolchain";
import { LanguageStatusItems } from "./ui/LanguageStatusItems";
import { getReadOnlyDocumentProvider } from "./ui/ReadOnlyDocumentProvider";
import { showToolchainError, walkthroughOffersToolchainInstall } from "./ui/ToolchainSelection";
import { checkAndWarnAboutWindowsSymlinks } from "./ui/win32";
import { Disposable } from "./utilities/Disposable";
import { globDirectory } from "./utilities/filesystem";
import { getErrorDescription } from "./utilities/utilities";
import { Version } from "./utilities/version";

/** Global state key recording that the extension has activated at least once. */
const HAS_ACTIVATED_KEY = "swift.hasActivated";

type UninitializedState = {
    type: "uninitialized";
};

type InitializingState = {
    type: "initializing";
    promise: Promise<WorkspaceContext>;
    cancel(): void;
    activatedBy: Error;
};

type ActiveState = {
    type: "active";
    context: WorkspaceContext;
    subscriptions: Disposable[];
    activatedBy: Error;
};

type FailedState = {
    type: "failed";
    error: unknown;
    activatedBy: Error;
};

type State = UninitializedState | InitializingState | ActiveState | FailedState;

export class InternalSwiftExtensionApi implements SwiftExtensionApi {
    private state: State = { type: "uninitialized" };
    private subscriptions: Disposable[] = [];

    private workspaceChangeEmitter = new vscode.EventEmitter<WorkspaceContext>();

    get onDidChangeWorkspaceContext(): vscode.Event<WorkspaceContext> {
        return this.workspaceChangeEmitter.event;
    }

    get workspaceContext(): WorkspaceContext | undefined {
        if (this.state.type !== "active") {
            return undefined;
        }
        return this.state.context;
    }

    /** The absolute file path to the extension's installation directory. */
    get extensionPath(): string {
        return this.extensionContext.extensionPath;
    }

    contextKeys: ContextKeys;

    outputChannel: vscode.OutputChannel;

    loggerFactory: SwiftLoggerFactory;

    logger: SwiftLogger;

    private outputChannelTransport: OutputChannelTransport;

    constructor(
        public readonly version: Version,
        private readonly extensionContext: vscode.ExtensionContext
    ) {
        this.contextKeys = new ContextKeyManager();
        const logSetupStartTime = Date.now();
        this.outputChannel = vscode.window.createOutputChannel("Swift");
        this.outputChannelTransport = new OutputChannelTransport(this.outputChannel, {
            level: configuration.outputChannelLogLevel,
        });
        this.loggerFactory = new SwiftLoggerFactory(extensionContext.logUri);
        this.logger = this.loggerFactory.createLogger("swift-vscode-extension.log", [
            this.outputChannelTransport,
        ]);
        const logSetupElapsed = Date.now() - logSetupStartTime;
        this.logger.info(`Log setup completed in ${logSetupElapsed}ms`);
    }

    /**
     * Handler for configuration change events that triggers a reload of the extension
     * if the setting changed requires one.
     *
     * @param ctx The workspace context.
     * @returns A disposable that unregisters the provider when disposed.
     */
    private handleConfigurationChangeEvent(event: vscode.ConfigurationChangeEvent): void {
        if (event.affectsConfiguration("swift.outputChannelLogLevel")) {
            this.logger.trace("Configuration changed: swift.outputChannelLogLevel", {
                label: "Extension",
            });
            this.outputChannelTransport.level = configuration.outputChannelLogLevel;
        }
        // Toolchain configuration changes require a reload of the workspace
        if (
            (event.affectsConfiguration("swift.path") &&
                configuration.path !==
                    this.workspaceContext?.currentFolder?.toolchain.swiftFolderPath) ||
            event.affectsConfiguration("swift.swiftEnvironmentVariables")
        ) {
            this.logger.debug(
                "Configuration changed: toolchain settings changed, reloading workspace context",
                { label: "Extension" }
            );
            this.reloadWorkspaceContext();
        }
        // on sdk config change, restart sourcekit-lsp
        if (
            event.affectsConfiguration("swift.SDK") ||
            event.affectsConfiguration("swift.swiftSDK")
        ) {
            this.logger.debug("Configuration changed: SDK settings changed, restarting LSP", {
                label: "Extension",
            });
            void vscode.commands.executeCommand(Commands.RESTART_LSP).then(() => {
                /* Put in worker queue */
            });
        }
    }

    async waitForWorkspaceContext(): Promise<WorkspaceContext> {
        this.logger.trace(`Waiting for workspace context, state=${this.state.type}`, {
            label: "Extension",
        });
        if (this.state.type === "uninitialized") {
            throw new Error("The Swift extension has not been activated yet.");
        }
        if (this.state.type === "failed") {
            throw this.state.error;
        }
        if (this.state.type === "active") {
            return this.state.context;
        }
        const result = await this.state.promise;
        this.logger.trace("Waiting for workspace context: resolved", { label: "Extension" });
        return result;
    }

    async withWorkspaceContext<T>(task: (ctx: WorkspaceContext) => T | Promise<T>): Promise<T> {
        const workspaceContext = await this.waitForWorkspaceContext();
        return await task(workspaceContext);
    }

    // This method is synchronous on purpose. All asynchronous loading should be done within initializeWorkspace()
    // to avoid delaying extension activation.
    activate(callSite?: Error): void {
        this.logger.trace(`Activate called, state=${this.state.type}`, { label: "Extension" });
        if (this.state.type !== "uninitialized") {
            this.logger.error(
                new Error(
                    `Cannot activate the Swift extension: it is in the "${this.state.type}" state instead of "uninitialized". This usually means a previous deactivation did not complete. The previous activation originated from:`,
                    { cause: this.state.activatedBy }
                )
            );
            throw new Error("The Swift extension has already been activated.", {
                cause: this.state.activatedBy,
            });
        }

        const activatedBy = callSite ?? Error("Extension was activated by:");
        activatedBy.name = "ActivatedBy";

        const activationStartTime = Date.now();
        const isFirstActivation = !this.extensionContext.globalState.get<boolean>(
            HAS_ACTIVATED_KEY,
            false
        );
        void this.extensionContext.globalState.update(HAS_ACTIVATED_KEY, true);
        try {
            this.logger.info(
                `Activating Swift for Visual Studio Code ${this.extensionContext.extension.packageJSON.version}...`
            );

            checkAndWarnAboutWindowsSymlinks(this.logger);
            void checkForSwiftlyInstallation(
                this.extensionContext.extensionPath,
                this.contextKeys,
                this.logger
            );
            void checkForSwiftLangInstallation();

            const subscriptionsStartTime = Date.now();
            this.subscriptions.push(new SwiftEnvironmentVariablesManager(this.extensionContext));
            this.subscriptions.push(SwiftTerminalProfileProvider.register());

            this.subscriptions.push(...registerCommands(this));
            this.subscriptions.push(registerDebugger(this));

            this.subscriptions.push(new SelectedXcodeWatcher(this, process.platform));
            if (Swiftly.isSupported()) {
                this.subscriptions.push(new SwiftlyToolchainWatcher(this));
            }

            // swift module document provider
            this.subscriptions.push(getReadOnlyDocumentProvider());

            // Watch for configuration changes the trigger a reload of the extension if necessary.
            this.subscriptions.push(
                vscode.workspace.onDidChangeConfiguration(this.handleConfigurationChangeEvent, this)
            );

            const subscriptionsElapsed = Date.now() - subscriptionsStartTime;
            this.logger.trace(
                `Activation subscriptions registered in ${subscriptionsElapsed}ms (${this.subscriptions.length} subscriptions)`,
                { label: "Extension" }
            );

            const finalStepsStartTime = Date.now();
            const cancellationSource = new vscode.CancellationTokenSource();
            const logger = this.logger;
            logger.trace("Extension state: uninitialized -> initializing (activate)", {
                label: "Extension",
            });
            this.state = {
                type: "initializing",
                activatedBy,
                promise: this.initializeWorkspace(cancellationSource.token, isFirstActivation)
                    .then(async ({ workspaceContext, subscriptions }) => {
                        if (cancellationSource.token.isCancellationRequested) {
                            this.logger.trace(
                                "Workspace initialized after activation was cancelled, disposing",
                                { label: "Extension" }
                            );
                            await workspaceContext.dispose();
                            subscriptions.forEach(s => s.dispose());
                            throw new vscode.CancellationError();
                        }

                        this.logger.trace("Extension state: initializing -> active (activate)", {
                            label: "Extension",
                        });
                        this.state = {
                            type: "active",
                            activatedBy,
                            context: workspaceContext,
                            subscriptions,
                        };
                        this.workspaceChangeEmitter.fire(workspaceContext);
                        this.logger.trace("Fired onDidChangeWorkspaceContext (activate)", {
                            label: "Extension",
                        });
                        return workspaceContext;
                    })
                    .catch(error => {
                        if (!cancellationSource.token.isCancellationRequested) {
                            this.logger.debug(
                                `Extension state: initializing -> failed (activate): ${getErrorDescription(error)}`,
                                { label: "Extension" }
                            );
                            this.state = { type: "failed", activatedBy, error };
                        } else {
                            this.logger.trace(
                                `Activation initialization rejected after cancellation: ${getErrorDescription(error)}`,
                                { label: "Extension" }
                            );
                        }
                        throw error;
                    }),
                cancel() {
                    logger.trace("Cancelling workspace initialization (activate)", {
                        label: "Extension",
                    });
                    cancellationSource.cancel();
                },
            };
            // Mark the extension as activated.
            this.contextKeys.isActivated = true;
            const finalStepsElapsed = Date.now() - finalStepsStartTime;

            const totalActivationTime = Date.now() - activationStartTime;
            this.logger.info(
                `Extension activation completed in ${totalActivationTime}ms (subscriptions: ${subscriptionsElapsed}ms, final-steps: ${finalStepsElapsed}ms)`
            );
        } catch (error) {
            this.logger.trace(
                `Extension state: ${this.state.type} -> failed (activation threw): ${getErrorDescription(error)}`,
                { label: "Extension" }
            );
            this.state = { type: "failed", error, activatedBy };
            const errorMessage = getErrorDescription(error);
            // show this error message as the VS Code error message only shows when running
            // the extension through the debugger
            void vscode.window.showErrorMessage(
                `Activating Swift extension failed: ${errorMessage}`
            );
        }
    }

    private async initializeWorkspace(
        token: vscode.CancellationToken,
        isFirstActivation: boolean = false
    ): Promise<{
        workspaceContext: WorkspaceContext;
        subscriptions: Disposable[];
    }> {
        if (token.isCancellationRequested) {
            this.logger.trace("Workspace initialization cancelled before start", {
                label: "Extension",
            });
            throw new vscode.CancellationError();
        }

        this.logger.trace("Workspace initialization: creating active toolchain", {
            label: "Extension",
        });
        const activationStartTime = Date.now();
        const toolchainStartTime = Date.now();
        const toolchain = await createActiveToolchain(
            this.extensionContext.extensionPath,
            this.contextKeys,
            this.logger,
            isFirstActivation
        );
        const toolchainElapsed = Date.now() - toolchainStartTime;
        this.logger.trace(
            `Workspace initialization: toolchain created in ${toolchainElapsed}ms (${toolchain.swiftFolderPath})`,
            { label: "Extension" }
        );

        if (token.isCancellationRequested) {
            this.logger.trace("Workspace initialization cancelled after toolchain creation", {
                label: "Extension",
            });
            throw new vscode.CancellationError();
        }

        const workspaceContextStartTime = Date.now();
        const workspaceContext = new WorkspaceContext(
            this.extensionContext,
            this.contextKeys,
            this.outputChannel,
            this.loggerFactory,
            this.logger,
            toolchain
        );
        const workspaceContextElapsed = Date.now() - workspaceContextStartTime;
        this.logger.trace(
            `Workspace initialization: WorkspaceContext created in ${workspaceContextElapsed}ms`,
            { label: "Extension" }
        );

        const subscriptionsStartTime = Date.now();
        const subscriptions: Disposable[] = [];

        // Register task provider.
        subscriptions.push(
            vscode.tasks.registerTaskProvider("swift", workspaceContext.taskProvider)
        );

        // Register swift plugin task provider.
        subscriptions.push(
            vscode.tasks.registerTaskProvider("swift-plugin", workspaceContext.pluginProvider)
        );

        // Register the language status bar items.
        subscriptions.push(new LanguageStatusItems(workspaceContext));

        // project panel provider
        const dependenciesView = vscode.window.createTreeView("projectPanel", {
            treeDataProvider: workspaceContext.projectPanel,
            showCollapseAll: true,
        });
        workspaceContext.projectPanel.observeFolders(dependenciesView);
        subscriptions.push(dependenciesView);

        // observer that will resolve package and build launch configurations
        subscriptions.push(workspaceContext.onDidChangeFolders(handleFolderEvent(this.logger)));
        subscriptions.push(TestExplorer.observeFolders(workspaceContext));
        subscriptions.push(PlaygroundProvider.observeFolders(workspaceContext));

        subscriptions.push(registerSourceKitSchemaWatcher(workspaceContext));

        // observer for logging workspace folder addition/removal
        subscriptions.push(
            workspaceContext.onDidChangeFolders(({ folder, operation }) => {
                this.logger.info(`${operation}: ${folder?.folder.fsPath}`, { label: folder?.name });
            })
        );

        const subscriptionsElapsed = Date.now() - subscriptionsStartTime;

        // setup workspace context with initial workspace folders
        const workspaceFoldersStartTime = Date.now();
        this.logger.trace(
            `Workspace initialization: subscriptions registered in ${subscriptionsElapsed}ms, adding workspace folders`,
            { label: "Extension" }
        );
        await workspaceContext.addWorkspaceFolders();
        const workspaceFoldersElapsed = Date.now() - workspaceFoldersStartTime;
        this.logger.trace(
            `Workspace initialization: workspace folders added in ${workspaceFoldersElapsed}ms`,
            { label: "Extension" }
        );

        if (token.isCancellationRequested) {
            this.logger.trace(
                "Workspace initialization cancelled after adding workspace folders, disposing",
                { label: "Extension" }
            );
            subscriptions.forEach(s => s.dispose());
            await workspaceContext.dispose();
            throw new vscode.CancellationError();
        }

        const totalActivationTime = Date.now() - activationStartTime;
        this.logger.info(
            `Workspace initialization completed in ${totalActivationTime}ms (toolchain: ${toolchainElapsed}ms, workspace-context: ${workspaceContextElapsed}ms, subscriptions: ${subscriptionsElapsed}ms, workspace-folders: ${workspaceFoldersElapsed}ms)`
        );

        return { workspaceContext, subscriptions };
    }

    reloadWorkspaceContext(): void {
        this.logger.debug(`Reload workspace context called, state=${this.state.type}`, {
            label: "Extension",
        });
        if (this.state.type === "uninitialized") {
            throw new Error("The Swift extension has not been activated yet.");
        }
        const previousState = this.state;

        let disposePromise = Promise.resolve();
        if (previousState.type === "initializing") {
            this.logger.debug("Reload: cancelling in-progress initialization", {
                label: "Extension",
            });
            previousState.cancel();
            disposePromise = previousState.promise.then(
                () => {},
                () => {}
            );
        } else if (previousState.type === "active") {
            this.logger.trace("Reload: disposing active workspace context", {
                label: "Extension",
            });
            previousState.subscriptions.forEach(s => s.dispose());
            disposePromise = previousState.context.dispose();
        }
        const cancellationSource = new vscode.CancellationTokenSource();
        const activatedBy = previousState.activatedBy;
        const logger = this.logger;
        logger.trace(`Extension state: ${previousState.type} -> initializing (reload)`, {
            label: "Extension",
        });
        this.state = {
            type: "initializing",
            activatedBy,
            promise: disposePromise
                .catch(error =>
                    this.logger.error(
                        Error("Failed to dispose of WorkspaceContext before reloading.", {
                            cause: error,
                        })
                    )
                )
                .then(() => {
                    this.logger.trace("Reload: previous context disposed, initializing workspace", {
                        label: "Extension",
                    });
                    return this.initializeWorkspace(cancellationSource.token);
                })
                .then(({ workspaceContext, subscriptions }) => {
                    if (cancellationSource.token.isCancellationRequested) {
                        this.logger.trace("Workspace initialized after reload was cancelled", {
                            label: "Extension",
                        });
                        throw new vscode.CancellationError();
                    }

                    this.logger.trace("Extension state: initializing -> active (reload)", {
                        label: "Extension",
                    });
                    this.state = {
                        type: "active",
                        activatedBy,
                        context: workspaceContext,
                        subscriptions,
                    };
                    this.workspaceChangeEmitter.fire(workspaceContext);
                    this.logger.trace("Fired onDidChangeWorkspaceContext (reload)", {
                        label: "Extension",
                    });
                    return workspaceContext;
                })
                .catch(error => {
                    if (!cancellationSource.token.isCancellationRequested) {
                        this.logger.debug(
                            `Extension state: initializing -> failed (reload): ${getErrorDescription(error)}`,
                            { label: "Extension" }
                        );
                        this.state = { type: "failed", activatedBy, error };
                    } else {
                        this.logger.trace(
                            `Reload initialization rejected after cancellation: ${getErrorDescription(error)}`,
                            { label: "Extension" }
                        );
                    }
                    throw error;
                }),
            cancel() {
                logger.trace("Cancelling workspace initialization (reload)", {
                    label: "Extension",
                });
                cancellationSource.cancel();
            },
        };
    }

    async deactivate(): Promise<void> {
        const currentState = this.state;
        const deactivateStartTime = Date.now();
        this.logger.debug(`Extension state: ${currentState.type} -> uninitialized (deactivate)`, {
            label: "Extension",
        });
        this.state = { type: "uninitialized" };
        this.contextKeys.isActivated = false;
        if (currentState.type === "initializing") {
            currentState.cancel();
        }
        if (currentState.type === "active") {
            this.logger.trace("Deactivate: disposing workspace context", { label: "Extension" });
            await currentState.context.dispose();
            this.logger.trace("Deactivate: workspace context disposed", { label: "Extension" });
            currentState.subscriptions.forEach(s => s.dispose());
        }
        this.logger.trace(`Deactivate: disposing ${this.subscriptions.length} subscriptions`, {
            label: "Extension",
        });
        this.subscriptions.forEach(subscription => subscription.dispose());
        this.subscriptions.length = 0;
        this.logger.debug(`Deactivate completed in ${Date.now() - deactivateStartTime}ms`, {
            label: "Extension",
        });
    }

    dispose(): void {
        this.logger.trace("Disposing extension API", { label: "Extension" });
        this.outputChannel.dispose();
        this.logger.dispose();
        this.subscriptions.forEach(s => s.dispose());
    }
}

/**
 * Checks whether or not Swiftly is installed and updates context keys appropriately.
 */
export async function checkForSwiftlyInstallation(
    extensionPath: string,
    contextKeys: ContextKeys,
    logger: SwiftLogger
): Promise<void> {
    contextKeys.supportsSwiftlyInstall = false;
    if (!Swiftly.isSupported()) {
        logger.debug(`Swiftly is not available on ${process.platform}`);
        return Promise.resolve();
    }

    // Don't block extension activation waiting for Swiftly checks
    const isSwiftlyInstalled = await Swiftly.isInstalled();
    try {
        if (!isSwiftlyInstalled) {
            logger.debug("Swiftly is not installed on this system.");
            await checkAndPromptToInstallSwiftly(extensionPath, logger);
            return;
        }
        const version = await Swiftly.version(logger);
        if (!version) {
            logger.warn("Unable to determine Swiftly version.");
            return;
        }
        logger.debug(`Detected Swiftly version ${version}.`);
        contextKeys.supportsSwiftlyInstall = version.isGreaterThanOrEqual({
            major: 1,
            minor: 1,
            patch: 0,
        });
    } catch (error) {
        logger.error(Error("Failed to verify Swiftly installation.", { cause: error }));
    }
}

/**
 * Checks if `swift --version` works, and updates the `swiftInstalled` context variable.
 *
 * The welcome walkthrough uses this context variable to render a check mark once Swift is
 * available on the system.
 */
async function checkForSwiftLangInstallation(): Promise<void> {
    const isInstalled = await isSwiftInstalled();
    await vscode.commands.executeCommand("setContext", "swiftInstalled", isInstalled);
}

/**
 * Checks for .swift-version file(s) in the workspace. If any are found then the user will be prompted to install Swiftly.
 */
async function checkAndPromptToInstallSwiftly(
    extensionRoot: string,
    logger: SwiftLogger
): Promise<void> {
    // Bail early if the user has disabled the swiftly install prompt, or is ignoring .swift-version files, globally
    if (
        configuration.folder(undefined).disableSwiftlyInstallPrompt ||
        configuration.folder(undefined).ignoreSwiftVersionFile
    ) {
        logger?.debug("Swiftly installation prompt is suppressed");
        return;
    }
    // Check to see if there are any .swift-version files in the workspace
    const swiftVersionFiles = await findSwiftVersionFilesInWorkspace();
    const allSwiftVersionsWithUndefined = await Promise.all(
        swiftVersionFiles.map(async file => {
            // Validate that the configuration for the folder containing the
            // .swift-version file does not disable the swiftly install prompt or ignore swiftly
            const workspaceFolder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file));
            if (
                workspaceFolder &&
                (configuration.folder(workspaceFolder).disableSwiftlyInstallPrompt ||
                    configuration.folder(workspaceFolder).ignoreSwiftVersionFile)
            ) {
                logger?.debug("Swiftly installation prompt is suppressed");
                return undefined;
            }
            return (await fs.readFile(file, "utf-8")).trim();
        })
    );
    const allSwiftVersions: string[] = allSwiftVersionsWithUndefined.filter(
        (v): v is string => v !== undefined && v.length > 0
    );
    const uniqueSwiftVersions = [...new Set(allSwiftVersions)];
    if (uniqueSwiftVersions.length === 0) {
        return;
    }
    logger.debug(`Detected swift version file(s): ${uniqueSwiftVersions.join(", ")}`);
    logger.debug("Prompting user to install Swiftly.");
    await handleMissingSwiftly(uniqueSwiftVersions, extensionRoot, logger);
}

/**
 * Checks if any workspace folder contains a .swift-version file
 */
function findSwiftVersionFilesInWorkspace(): Promise<string[]> {
    return Promise.all(
        (vscode.workspace.workspaceFolders ?? []).map(folder => {
            return globDirectory(folder.uri, "**/.swift-version", {
                absolute: true,
                onlyFiles: true,
                // Symlinked packages (e.g. in node_modules) can form cycles that never terminate
                followSymbolicLinks: false,
            });
        })
    ).then(results => results.reduceRight((prev, curr) => prev.concat(curr), []));
}

function handleFolderEvent(logger: SwiftLogger): (event: FolderEvent) => Promise<void> {
    // function called when a folder is added. I broke this out so we can trigger it
    // without having to await for it.
    async function folderAdded(folder: FolderContext, workspace: WorkspaceContext) {
        const disableAutoResolve = configuration.folder(folder.workspaceFolder).disableAutoResolve;
        const backgroundCompilationEnabled = configuration.backgroundCompilation.enabled;
        logger.debug(
            `Folder added handler: disableAutoResolve=${disableAutoResolve}, backgroundCompilation=${backgroundCompilationEnabled}`,
            { label: folder.name }
        );
        if (!disableAutoResolve || backgroundCompilationEnabled) {
            // if background compilation is set then run compile at startup unless
            // this folder is a sub-folder of the workspace folder. This is to avoid
            // kicking off compile for multiple projects at the same time
            if (
                configuration.backgroundCompilation.enabled &&
                folder.workspaceFolder.uri === folder.folder
            ) {
                logger.trace("Folder added handler: running background compilation", {
                    label: folder.name,
                });
                await folder.backgroundCompilation.runTask();
                logger.trace("Folder added handler: background compilation finished", {
                    label: folder.name,
                });
            } else {
                logger.trace("Folder added handler: resolving dependencies", {
                    label: folder.name,
                });
                await resolveFolderDependencies(folder, true);
                logger.trace("Folder added handler: dependencies resolved", {
                    label: folder.name,
                });
            }

            if (folder.toolchain.swiftVersion.isGreaterThanOrEqual(new Version(5, 6, 0))) {
                void workspace.statusItem.showStatusWhileRunning(
                    `Loading Swift Plugins (${FolderContext.uriName(folder.workspaceFolder.uri)})`,
                    async () => {
                        logger.trace("Loading Swift plugins", { label: folder.name });
                        await folder.loadSwiftPlugins(logger);
                        logger.trace("Swift plugins loaded", { label: folder.name });
                        workspace.contextKeys.updateForPlugins(workspace.folders);
                    }
                );
            }
        }
    }

    return async ({ folder, operation, workspace }) => {
        if (!folder) {
            logger.trace(`Folder event handler: ${operation} with no folder, ignoring`, {
                label: "Extension",
            });
            return;
        }

        logger.trace(`Folder event handler: ${operation}`, { label: folder.name });
        switch (operation) {
            case FolderOperation.add:
                // Create launch.json files based on package description, don't block execution.
                void makeDebugConfigurations(folder);

                // Do not await for this, let packages resolve in parallel
                void folder.swiftPackage.foundPackage.then(async foundPackage => {
                    logger.trace(`Folder event handler: foundPackage=${foundPackage}`, {
                        label: folder.name,
                    });
                    if (foundPackage) {
                        await folderAdded(folder, workspace);
                    }
                });
                break;

            case FolderOperation.packageUpdated:
                // Create launch.json files based on package description, don't block execution.
                void makeDebugConfigurations(folder);

                if (
                    (await folder.swiftPackage.foundPackage) &&
                    !configuration.folder(folder.workspaceFolder).disableAutoResolve
                ) {
                    await resolveFolderDependencies(folder, true);
                }
                break;

            case FolderOperation.resolvedUpdated:
                if (
                    (await folder.swiftPackage.foundPackage) &&
                    !configuration.folder(folder.workspaceFolder).disableAutoResolve
                ) {
                    await resolveFolderDependencies(folder, true);
                }
        }
    };
}

async function createActiveToolchain(
    extensionPath: string,
    contextKeys: ContextKeys,
    logger: SwiftLogger,
    isFirstActivation: boolean
): Promise<SwiftToolchain> {
    try {
        logger.trace("Creating active toolchain", { label: "Extension" });
        const toolchain = await SwiftToolchain.create(extensionPath, logger);
        toolchain.logDiagnostics(logger);
        contextKeys.updateKeysBasedOnActiveVersion(toolchain.swiftVersion);
        return toolchain;
    } catch (error) {
        logger.debug(`Failed to create active toolchain: ${getErrorDescription(error)}`, {
            label: "Extension",
        });
        if (walkthroughOffersToolchainInstall(isFirstActivation)) {
            logger.info(
                "No Swift toolchain found. The welcome walkthrough offers to install one.",
                { label: "Extension" }
            );
            throw error;
        }
        if (!(await showToolchainError())) {
            throw error;
        }
        logger.trace("Retrying active toolchain creation", { label: "Extension" });
        return await createActiveToolchain(extensionPath, contextKeys, logger, isFirstActivation);
    }
}
