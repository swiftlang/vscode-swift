//===----------------------------------------------------------------------===//
//
// This source file is part of the VS Code Swift open source project
//
// Copyright (c) 2026 the VS Code Swift project authors
// Licensed under Apache License v2.0
//
// See LICENSE.txt for license information
// See CONTRIBUTORS.txt for the list of VS Code Swift project authors
//
// SPDX-License-Identifier: Apache-2.0
//
//===----------------------------------------------------------------------===//
import * as vscode from "vscode";

import { Workbench } from "../utilities/commands";

/** Options that customize the restart prompt. */
export interface RestartPromptOptions {
    /**
     * Whether macOS is missing the Xcode Command Line Tools required to use Swift. When true,
     * the prompt explains how to install them before restarting.
     */
    missingCommandLineTools?: boolean;
}

/**
 * Prompts the user to restart their editor after an installation has been completed.
 *
 * @param type The type of installation that was completed. Changes the displayed message.
 * @param options Additional options for the prompt.
 */
export async function promptToRestartAfterInstallation(
    type: "Swiftly" | "toolchain",
    options: RestartPromptOptions = {}
): Promise<void> {
    const editorName = vscode.env.appName;
    await promptToQuit(
        `You must restart ${editorName} in order for the ${type} installation to take effect.` +
            commandLineToolsDetail(options.missingCommandLineTools)
    );
}

/**
 * Prompts the user to quit their editor after Swiftly installed but one or more toolchains
 * failed to install, so that the installation can be retried on the next launch.
 *
 * @param versions The toolchain versions that failed to install.
 * @param options Additional options for the prompt.
 */
export async function promptToRestartAfterFailedToolchainInstallation(
    versions: string[],
    options: RestartPromptOptions = {}
): Promise<void> {
    const editorName = vscode.env.appName;
    await promptToQuit(
        `Swiftly was successfully installed. Installing Swift version ${versions.join(", ")} failed. Quit ${editorName} to try again.` +
            commandLineToolsDetail(options.missingCommandLineTools)
    );
}

/**
 * Returns the instructions to include in a restart prompt when macOS is missing the Xcode
 * Command Line Tools, or an empty string when they are not required.
 */
function commandLineToolsDetail(missing: boolean | undefined): string {
    if (!missing) {
        return "";
    }
    return (
        "\n\nmacOS also requires the Xcode Command Line Tools. Before restarting, install them by " +
        'running "xcode-select --install" in a terminal. If macOS asks to install the command ' +
        'line developer tools, choose "Install".'
    );
}

async function promptToQuit(detail: string): Promise<void> {
    const editorName = vscode.env.appName;
    const selection = await vscode.window.showInformationMessage(
        `Restart ${editorName}`,
        {
            modal: true,
            detail,
        },
        `Quit ${editorName}`
    );
    if (selection === `Quit ${editorName}`) {
        await vscode.commands.executeCommand(Workbench.ACTION_QUIT);
    }
}
