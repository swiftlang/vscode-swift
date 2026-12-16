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
 * Where to insert a word in GettingStarted.md: before "complex" in the overview's first
 * sentence, "Sloths are complex creatures that require careful creation and a suitable habitat."
 */
const EDIT_POSITION = { line: 11, column: 12 };

/**
 * Previewing a DocC article from Apple's SlothCreator sample beside its source, as the original
 * recording did, then editing the article and watching the preview update as you type.
 */
export const previewDocumentation: Scenario = {
    name: "previewDocumentation",
    asset: "assets/walkthrough/images/previewDocumentation.gif",
    project: "SlothCreator",
    // The original was recorded in a larger window and scaled down, so it shows more of the
    // article and its preview. Zooming out shows about as much, and keeps text sharp.
    settings: { "window.zoomLevel": -1.5 },
    sidebarWidth: 226,
    async run({ page, workbench, output }) {
        await workbench.openFile("Sources/SlothCreator/SlothCreator.docc/GettingStarted.md");
        await workbench.waitForIdle();
        await workbench.clearNotifications();
        await workbench.parkPointer();

        await captureRecording(page, output, async () => {
            await page.waitForTimeout(800);
            await workbench.clickEditorAction("Preview Documentation");
            await page
                .locator(".tabs-container .tab", { hasText: "Preview Swift Documentation" })
                .waitFor({ state: "visible" });
            // Give the preview time to render the article.
            await page.waitForTimeout(3000);

            await workbench.goToLine(EDIT_POSITION.line, EDIT_POSITION.column);
            await workbench.type("incredibly ");
            await workbench.parkPointer();
            await page.waitForTimeout(2500);
        });
    },
};
