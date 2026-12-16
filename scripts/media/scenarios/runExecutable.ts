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
import { Page } from "playwright-core";

import { captureRecording } from "../capture";
import { SWIFT_TIMEOUT } from "../workbench";
import { Scenario } from "./scenario";

/**
 * Running the hello-world executable from its code lens, then again from the Swift Project
 * view. The program's output appears in the Debug Console both times.
 */
export const runExecutable: Scenario = {
    name: "runExecutable",
    asset: "assets/walkthrough/images/runExecutable.gif",
    project: "hello-world",
    debuggedProduct: "hello_world",
    sidebarWidth: 379,
    async run({ page, workbench, output }) {
        await workbench.openFile("Sources/hello_world/hello_world.swift");
        await workbench.waitForIdle();
        await workbench.clearNotifications();
        await workbench.parkPointer();

        // The pauses follow the original recording's pacing, which gives time to read each step.
        await captureRecording(page, output, async () => {
            await page.waitForTimeout(2000);
            await workbench.clickCodeLens("Run hello_world");
            const firstRun = await waitForProgramToExit(page);
            await page.waitForTimeout(2500);

            await workbench.expandView("Swift Project");
            await page.waitForTimeout(1000);
            await workbench.expandTreeItem("Targets", "Swift Project");
            await page.waitForTimeout(1000);
            const target = workbench.treeItem("hello_world", "Swift Project").first();
            await workbench.click(target);
            await page.waitForTimeout(2000);
            await workbench.click(
                target.locator(".action-label[aria-label^='Run Swift executable']")
            );
            await waitForProgramToExit(page, firstRun);
            await workbench.parkPointer();
            await page.waitForTimeout(1500);
        });
    },
};

/**
 * Waits until the Debug Console reports that the program exited, and returns its process ID.
 * Each run gets a new Debug Console, so to wait for another run, pass the previous run's ID.
 */
async function waitForProgramToExit(page: Page, previousProcess?: string): Promise<string> {
    const exits = page.locator(".repl .monaco-list-row", { hasText: /Process \d+ exited/ });
    const deadline = Date.now() + SWIFT_TIMEOUT;
    while (Date.now() < deadline) {
        for (const text of await exits.allInnerTexts()) {
            const process = /Process (\d+) exited/.exec(text)?.[1];
            if (process !== undefined && process !== previousProcess) {
                return process;
            }
        }
        await page.waitForTimeout(250);
    }
    throw new Error("The Debug Console didn't report that the program exited.");
}
