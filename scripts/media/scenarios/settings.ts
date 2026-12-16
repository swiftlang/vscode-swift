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
import { Scenario } from "./scenario";

/**
 * Opening Settings, searching for "swift", as the original recording did, so that the table of
 * contents lists only the Swift extension under Extensions, and scrolling through its settings.
 */
export const settings: Scenario = {
    name: "settings",
    asset: "assets/walkthrough/images/settings.gif",
    settings: {
        // While Settings shows search results, its table of contents is expanded, and Swift has
        // sections of its own, so a single click would collapse it. With this, a single click
        // only selects Swift, which scrolls the settings to it.
        "workbench.tree.expandMode": "doubleClick",
    },
    async run({ page, workbench, output }) {
        await workbench.parkPointer();

        await captureRecording(page, output, async () => {
            await page.waitForTimeout(1000);
            await workbench.runCommand("Preferences: Open Settings (UI)", "open settings ui");
            // Settings can open in a tab or in a floating window, depending on
            // workbench.editor.useModal. Either way, its search box has keyboard focus.
            await page
                .locator(".settings-editor .settings-header .search-container")
                .waitFor({ state: "visible" });
            await page.waitForTimeout(600);
            await workbench.type("swift");
            const contents = page.locator(".settings-editor .settings-toc-container");
            const swift = contents.getByRole("treeitem", { name: /^Swift\b/ });
            await swift.waitFor({ state: "visible" });
            await page.waitForTimeout(1200);
            await workbench.click(swift);
            await page
                .locator(".settings-tree-container .setting-item-title", { hasText: "Swift:" })
                .first()
                .waitFor({ state: "visible" });
            await page.waitForTimeout(1500);
            await workbench.scroll(page.locator(".settings-tree-container"), 1500, 15);
            await page.waitForTimeout(1500);
        });
    },
};
