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
import * as path from "path";
import * as vscode from "vscode";

import configuration from "../configuration";
import { SwiftLogger } from "../logging/SwiftLogger";
import { isCommandLineToolsMissing } from "../toolchain/commandLineTools";
import { Swiftly } from "../toolchain/swiftly";
import {
    promptToRestartAfterFailedToolchainInstallation,
    promptToRestartAfterInstallation,
} from "../ui/RestartEditor";
import { installSwiftlyToolchainWithProgress } from "./installSwiftlyToolchain";

/**
 * Prompts user for Swiftly installation with directory customization options
 * @param logger Optional logger
 * @returns A promise that resolves to true if the user has opted to install swiftly, false otherwise
 */
export async function promptForSwiftlyInstallation(logger?: SwiftLogger): Promise<boolean> {
    const installMessage = `A .swift-version file was detected. Install Swiftly to automatically manage Swift toolchain versions for this project.`;

    const selection = await vscode.window.showWarningMessage(
        installMessage,
        { modal: false },
        "Install Swiftly",
        "Don't Show Again"
    );

    if (selection === "Install Swiftly") {
        const confirmation = await vscode.window.showInformationMessage(
            "Install Swiftly - The Swift Toolchain Version Manager",
            {
                modal: true,
                detail: `The Swift extension is going to install the swiftly toolchain manager on your behalf.

This process involves updating your shell profile in order to add swiftly to your PATH. Alternatively, you can also install swiftly yourself using the instructions at swift.org to customize the installation options.`,
            },
            "Continue",
            "Open Swiftly Documentation"
        );

        if (confirmation === "Continue") {
            return true;
        }

        if (confirmation === "Open Swiftly Documentation") {
            void vscode.env.openExternal(
                vscode.Uri.parse(
                    "https://www.swift.org/swiftly/documentation/swiftly/getting-started"
                )
            );
        }

        return false;
    }

    if (selection === "Don't Show Again") {
        await vscode.workspace
            .getConfiguration("swift")
            .update("disableSwiftlyInstallPrompt", true, vscode.ConfigurationTarget.Global);
        logger?.info("Swiftly installation prompt suppressed by user");
    }

    return false;
}

/**
 * Installs Swiftly with progress tracking and user feedback
 * @param options Installation options
 * @param logger Optional logger
 * @returns Promise<boolean> true if installation succeeded
 */
async function installSwiftlyWithProgress(logger?: SwiftLogger): Promise<boolean> {
    try {
        await vscode.window.withProgress(
            {
                location: vscode.ProgressLocation.Notification,
                title: "Installing Swiftly",
                cancellable: false,
            },
            async progress => {
                await Swiftly.installSwiftly(progress, logger);
            }
        );
        return true;
    } catch (error) {
        logger?.error(`Failed to install Swiftly: ${error}`);
        const message = error instanceof Error ? error.message : String(error);
        void vscode.window.showErrorMessage(`Failed to install Swiftly: ${message}`);
        return false;
    }
}

/**
 * Main function to handle missing Swiftly detection and installation
 * @param swiftVersionFiles A list of swift version files that will need to be installed
 * @param logger Optional logger
 * @returns Promise<boolean> true if Swiftly was installed or already exists
 */
export async function handleMissingSwiftly(
    swiftVersions: string[],
    extensionRoot: string,
    logger?: SwiftLogger,
    skipPrompt: boolean = false
): Promise<boolean> {
    if (configuration.folder(undefined).disableSwiftlyInstallPrompt) {
        logger?.debug("Swiftly installation prompt is suppressed");
        return false;
    }

    if (!skipPrompt) {
        // Prompt user for installation
        if (!(await promptForSwiftlyInstallation(logger))) {
            return false;
        }
    }

    // Install Swiftly
    if (!(await installSwiftlyWithProgress(logger))) {
        return false;
    }

    // Install toolchains
    const swiftlyPath = path.join(Swiftly.defaultHomeDir(), "bin/swiftly");
    const failedVersions: string[] = [];
    for (const version of swiftVersions) {
        await installSwiftlyToolchainWithProgress(version, extensionRoot, logger, swiftlyPath, {
            onError: () => {
                failedVersions.push(version);
            },
        });
    }

    // macOS also needs the Xcode Command Line Tools before Swift will work.
    const missingCommandLineTools = await isCommandLineToolsMissing(logger);

    // VS Code needs to be restarted after installing swiftly
    if (failedVersions.length > 0) {
        await promptToRestartAfterFailedToolchainInstallation(failedVersions, {
            missingCommandLineTools,
        });
    } else {
        await promptToRestartAfterInstallation("Swiftly", { missingCommandLineTools });
    }
    return true;
}
