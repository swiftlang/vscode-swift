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
import { captureScreenshot } from "../capture";
import { Scenario } from "./scenario";

/**
 * The hover over the language status item in the status bar, which shows the Swift toolchain
 * that the project uses and a link to select another.
 */
export const toolchainInfo: Scenario = {
    name: "toolchainInfo",
    asset: "assets/walkthrough/images/toolchainInfo.png",
    project: "hello-world",
    deviceScaleFactor: 2,
    async run({ page, workbench, output }) {
        await workbench.openFile("Sources/hello_world/hello_world.swift");
        await workbench.waitForIdle();
        await workbench.clearNotifications();
        await workbench.hover(workbench.languageStatus);
        const hover = page.locator(".hover-language-status").first();
        await hover.waitFor({ state: "visible" });
        // Let the hover finish fading in.
        await page.waitForTimeout(500);
        await captureScreenshot(page, output, {
            around: [hover, workbench.languageStatus],
            showPointer: true,
        });
    },
};
