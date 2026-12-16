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
import { SOURCE_DIR } from "../projects";
import { SWIFT_TIMEOUT } from "../workbench";
import { Scenario } from "./scenario";

/**
 * Opening an existing package from an empty window with File: Open Folder, then opening its
 * source file and hovering over the language status item, which shows that the extension has
 * activated and which toolchain it found. VS Code's own folder picker stands in for the
 * system's, which scripts can't drive.
 *
 * The original recording started on the Welcome page. This starts from an empty window instead,
 * as createNewProject does, so that it doesn't depend on what the Welcome page lists.
 */
export const openProject: Scenario = {
    name: "openProject",
    asset: "assets/walkthrough/images/openProject.gif",
    project: "hello-world",
    startsEmpty: true,
    settings: {
        // Start the folder picker in the folder that has the package.
        "files.dialog.defaultPath": SOURCE_DIR,
    },
    async run({ page, workbench, output }) {
        await workbench.showHomeAsTilde();
        await workbench.parkPointer();

        await captureRecording(page, output, async recording => {
            await page.waitForTimeout(1000);
            await workbench.runCommand("File: Open Folder...", "open folder");
            const picker = page.locator(".quick-input-widget", { hasText: "Open Folder" });
            await picker.waitFor({ state: "visible" });
            await page.waitForTimeout(600);
            // Choosing a folder in the list goes into it, ready to open.
            await workbench.click(
                picker.locator(".quick-input-list .monaco-list-row", { hasText: "hello-world" })
            );
            await page.waitForTimeout(600);
            await workbench.click(picker.locator(".monaco-button", { hasText: /^(Open|OK)$/ }));

            // Speed through VS Code reloading the window to open the folder.
            await recording.fastForward(() =>
                workbench
                    .treeItem("Sources")
                    .first()
                    .waitFor({ state: "visible", timeout: SWIFT_TIMEOUT })
            );
            await page.waitForTimeout(500);
            await workbench.expandTreeItem("Sources");
            await workbench.click(workbench.treeItem("hello_world.swift").first());
            // Speed through the extension activating and SourceKit-LSP starting up.
            await recording.fastForward(async () => {
                await workbench.languageStatus.waitFor({
                    state: "visible",
                    timeout: SWIFT_TIMEOUT,
                });
                await workbench.waitForIdle();
            });
            await page.waitForTimeout(800);
            await workbench.hover(workbench.languageStatus);
            await page.locator(".hover-language-status").first().waitFor({ state: "visible" });
            await page.waitForTimeout(2500);
        });
    },
};
