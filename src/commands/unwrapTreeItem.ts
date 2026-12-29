//===----------------------------------------------------------------------===//
//
// This source file is part of the VS Code Swift open source project
//
// Copyright (c) 2021-2024 the VS Code Swift project authors
// Licensed under Apache License v2.0
//
// See LICENSE.txt for license information
// See CONTRIBUTORS.txt for the list of VS Code Swift project authors
//
// SPDX-License-Identifier: Apache-2.0
//
//===----------------------------------------------------------------------===//
/**
 * Certain commands can be called via a VS Code TreeView, which passes an object with arguments.
 * If the command is called via a command palette or other means, the target will be a string.
 */
export function unwrapTreeItem(target?: unknown): string[] {
    if (target && typeof target === "object" && "args" in target) {
        const args = target.args ?? [];
        if (Array.isArray(args)) {
            const validatedArgs = [...args];
            if (validatedArgs.every(arg => typeof arg === "string")) {
                return validatedArgs;
            }
        }
        throw new TypeError("Command tree item args must be an array of strings.");
    } else if (typeof target === "string") {
        return [target];
    }
    return [];
}
