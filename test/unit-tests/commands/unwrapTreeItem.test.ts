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
import * as assert from "node:assert/strict";

import { unwrapTreeItem } from "@src/commands/unwrapTreeItem";

suite("unwrapTreeItem", () => {
    test("preserves direct string targets and tree item arguments", () => {
        assert.deepEqual(unwrapTreeItem("App"), ["App"]);
        assert.deepEqual(unwrapTreeItem({ args: ["App", "Other"] }), ["App", "Other"]);
    });

    test("returns a snapshot of validated arguments", () => {
        const args = ["App"];
        const validated = unwrapTreeItem({ args });
        args[0] = "Other";
        assert.deepEqual(validated, ["App"]);
    });

    test("preserves missing arguments and empty arrays", () => {
        for (const input of [
            undefined,
            null,
            {},
            { args: undefined },
            { args: null },
            { args: [] },
        ]) {
            assert.deepEqual(unwrapTreeItem(input), []);
        }
    });

    for (const [name, args] of [
        ["number", 42],
        ["string", "App"],
        ["object", {}],
        ["numeric array", [42]],
        ["mixed array", ["App", 42]],
        ["sparse array", new Array(1)],
    ] as const) {
        test(`rejects ${name} args before invoking a command`, () => {
            let invoked = 0;
            const runCommand = (..._args: string[]) => {
                invoked++;
            };
            assert.throws(() => runCommand(...unwrapTreeItem({ args })), {
                name: "TypeError",
                message: "Command tree item args must be an array of strings.",
            });
            assert.equal(invoked, 0);
        });
    }
});
