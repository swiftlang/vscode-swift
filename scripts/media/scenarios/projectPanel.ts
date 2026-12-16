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
 * Exploring Vapor in the Swift Project view: its dependencies and their versions, then its targets
 * and tasks. Vapor has about 20 direct dependencies, enough to fill the view on their own, so
 * Dependencies is collapsed again before the targets and tasks are expanded.
 */
export const projectPanel: Scenario = {
    name: "projectPanel",
    asset: "assets/readme/projectPanel.gif",
    project: "vapor",
    sidebarWidth: 340,
    async run({ page, workbench, output }) {
        await workbench.openFile("Sources/Vapor/Application.swift");
        await workbench.collapseView("vapor");
        await workbench.collapseView("Outline");
        await workbench.collapseView("Timeline");
        await workbench.expandView("Swift Project");
        // Wait for the project to load, so that each section expands straight away.
        await workbench
            .treeItem("Dependencies", "Swift Project")
            .first()
            .waitFor({ state: "visible" });
        await workbench.waitForIdle();
        await workbench.hidePanel();
        await workbench.clearNotifications();
        await workbench.focusEditor();
        await workbench.parkPointer();

        await captureRecording(page, output, async () => {
            await page.waitForTimeout(800);
            await workbench.expandTreeItem("Dependencies", "Swift Project");
            // Dependencies are labeled "Package <identity>" for screen readers.
            await workbench
                .treeItem("Package swift-nio", "Swift Project")
                .first()
                .waitFor({ state: "visible" });
            await page.waitForTimeout(2500);
            await workbench.collapseTreeItem("Dependencies", "Swift Project");
            await page.waitForTimeout(600);
            await workbench.expandTreeItem("Targets", "Swift Project");
            await workbench
                .treeItem("Vapor", "Swift Project")
                .first()
                .waitFor({ state: "visible" });
            await page.waitForTimeout(1200);
            await workbench.expandTreeItem("Tasks", "Swift Project");
            await workbench
                .treeItem("Build All", "Swift Project")
                .first()
                .waitFor({ state: "visible" });
            await workbench.parkPointer();
            await page.waitForTimeout(3000);
        });
    },
};
