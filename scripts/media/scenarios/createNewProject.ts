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
import { readdir } from "fs/promises";

import { captureRecording } from "../capture";
import { SOURCE_DIR } from "../projects";
import { SWIFT_TIMEOUT } from "../workbench";
import { Scenario } from "./scenario";

/**
 * Creating a package from the Executable template, starting from an empty window and ending
 * with its source file open. VS Code's own folder picker stands in for the system's, which
 * scripts can't drive.
 */
export const createNewProject: Scenario = {
    name: "createNewProject",
    asset: "assets/walkthrough/images/createNewProject.gif",
    settings: {
        // Open the new package straight away, as the original recording did.
        "swift.openAfterCreateNewProject": "always",
        // Start the folder picker in the folder that the package is created in.
        "files.dialog.defaultPath": SOURCE_DIR,
    },
    async run({ page, workbench, output, reserveSourceFolder }) {
        // The folder picker shows what's in the folder, which should only be the new package.
        // checkPrerequisites makes sure that it's empty at the start of the run, but this still
        // matters if a scenario that runs earlier leaves something there.
        if ((await readdir(SOURCE_DIR)).length > 0) {
            throw new Error(`${SOURCE_DIR} must be empty, because the folder picker shows it.`);
        }
        await reserveSourceFolder("hello-world");

        await workbench.showHomeAsTilde();
        await captureRecording(page, output, async recording => {
            await page.waitForTimeout(500);
            await workbench.runCommand("Swift: Create New Project...", "swift create");
            await workbench.pickQuickInputItem("Executable");

            const picker = page.locator(".quick-input-widget", { hasText: "Select a folder" });
            await picker.waitFor({ state: "visible" });
            await page.waitForTimeout(600);
            await workbench.click(picker.locator(".monaco-button", { hasText: "Select folder" }));

            await workbench.answerQuickInput(
                "Enter a name for your new swift project",
                "hello-world"
            );

            // Speed through creating the package and reloading the window to open it.
            await recording.fastForward(() =>
                workbench
                    .treeItem("Sources")
                    .first()
                    .waitFor({ state: "visible", timeout: SWIFT_TIMEOUT })
            );
            await page.waitForTimeout(500);
            await workbench.expandTreeItem("Sources");
            await workbench.click(workbench.treeItem("hello_world.swift").first());
            await workbench.parkPointer();
            // Speed through SourceKit-LSP starting up and indexing the package.
            await recording.fastForward(async () => {
                await page
                    .locator(".codelens-decoration", { hasText: "Run hello_world" })
                    .first()
                    .waitFor({ state: "visible", timeout: SWIFT_TIMEOUT });
                await workbench.waitForIdle();
            });
            await page.waitForTimeout(1500);
        });
    },
};
