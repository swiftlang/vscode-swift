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
import { captureRecording } from "../capture";
import { SWIFT_TIMEOUT } from "../workbench";
import { Scenario } from "./scenario";

/** The line of hello_world.swift with the program's print statement. */
const PRINT_LINE = 7;

/**
 * Setting a breakpoint in hello-world, debugging it from the editor's title bar, looking at its
 * variables when it stops at the breakpoint, and continuing to the end of the program.
 */
export const debugExecutable: Scenario = {
    name: "debugExecutable",
    asset: "assets/walkthrough/images/debugExecutable.gif",
    project: "hello-world",
    debuggedProduct: "hello_world",
    sidebarWidth: 379,
    async run({ page, workbench, output }) {
        await workbench.openFile("Sources/hello_world/hello_world.swift");
        await workbench.waitForIdle();
        await workbench.clearNotifications();
        await workbench.parkPointer();

        await captureRecording(page, output, async () => {
            await page.waitForTimeout(800);
            // Click in the margin to the left of the line number to add a breakpoint.
            const lineNumber = page
                .locator(".margin-view-overlays .line-numbers", {
                    hasText: new RegExp(`^${PRINT_LINE}$`),
                })
                .first();
            const box = await lineNumber.boundingBox();
            if (box === null) {
                throw new Error(`Couldn't find line ${PRINT_LINE} in the editor.`);
            }
            await workbench.movePointer(box.x - 8, box.y + box.height / 2);
            await page.mouse.down();
            await page.mouse.up();
            await page.waitForTimeout(600);

            const debugToolbar = page.locator(".debug-toolbar");
            await workbench.clickEditorAction("Debug Swift executable");
            await debugToolbar.waitFor({ state: "visible", timeout: SWIFT_TIMEOUT });
            await workbench.expandTreeItem("Scope Locals", "Variables");
            await workbench.treeItem("self", "Variables").first().waitFor({ state: "visible" });
            await workbench.parkPointer();
            await page.waitForTimeout(2000);

            await workbench.click(debugToolbar.getByRole("button", { name: /^Continue/ }));
            await debugToolbar.waitFor({ state: "hidden", timeout: SWIFT_TIMEOUT });
            await workbench.parkPointer();
            await page.waitForTimeout(2000);
        });
    },
};
