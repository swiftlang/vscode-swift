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
import { SwiftLogger } from "../logging/SwiftLogger";
import { pathExists } from "../utilities/filesystem";
import { execFile } from "../utilities/utilities";

/**
 * Determines whether macOS is missing the Xcode Command Line Tools.
 *
 * A developer directory is available when either the Command Line Tools or a full Xcode
 * installation has been selected with `xcode-select` and that directory still exists. Without
 * one, command line tools such as `git` will prompt the user to install the command line
 * developer tools, and Swift will not be able to build packages.
 *
 * Always returns `false` on platforms other than macOS.
 *
 * @param logger Optional logger for tracing the check
 * @returns `true` if macOS is missing the Command Line Tools, `false` otherwise
 */
export async function isCommandLineToolsMissing(logger?: SwiftLogger): Promise<boolean> {
    if (process.platform !== "darwin") {
        return false;
    }

    try {
        logger?.trace('Running "xcode-select -p"', { label: "CommandLineTools" });
        const { stdout } = await execFile("xcode-select", ["-p"]);
        const developerDir = stdout.trim();
        // `xcode-select` can keep pointing at a developer directory that has since been removed
        // (for example an uninstalled Xcode), so make sure the reported directory still exists.
        if (developerDir.length > 0 && (await pathExists(developerDir))) {
            return false;
        }
        logger?.trace(`Selected developer directory does not exist: ${developerDir || "<empty>"}`, {
            label: "CommandLineTools",
        });
        return true;
    } catch (error) {
        logger?.trace(`No developer directory found: ${error}`, { label: "CommandLineTools" });
        return true;
    }
}
