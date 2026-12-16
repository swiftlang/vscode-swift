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

/**
 * A problem with the computer that stops it capturing anything, such as a missing tool or a
 * display that's too small. It stops the whole run rather than failing each scenario in turn,
 * and its message explains it, so it's shown without a stack trace.
 */
export class CaptureError extends Error {
    constructor(message: string) {
        super(message);
        this.name = "CaptureError";
    }
}

/** The widest that messages for the terminal are wrapped to, so that they're easy to read. */
const MAX_MESSAGE_WIDTH = 100;

/**
 * Wraps a message at spaces to fit the terminal, rather than letting the terminal break lines
 * in the middle of words. Lines that start with "- " are list items, and their continuation
 * lines are indented to line up with their text.
 */
export function wrapForTerminal(message: string, columns = process.stderr.columns): string {
    const width = Math.min(columns || 80, MAX_MESSAGE_WIDTH);
    return message
        .split("\n")
        .map(line => {
            const leading = /^\s*/.exec(line)?.[0] ?? "";
            const indent = " ".repeat(/^\s*(?:- )?/.exec(line)?.[0].length ?? 0);
            const lines: string[] = [];
            let current = leading;
            for (const word of line.trim().split(" ")) {
                if (current.trim() !== "" && current.length + 1 + word.length > width) {
                    lines.push(current);
                    current = indent + word;
                } else {
                    current = current.trim() === "" ? current + word : `${current} ${word}`;
                }
            }
            return [...lines, current].join("\n");
        })
        .join("\n");
}
