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

/** How long Vapor's tests can take to run with code coverage. */
const VAPOR_TEST_TIMEOUT = 15 * 60_000;

/** How long the test run can take to start, which includes building anything that changed. */
const TEST_RUN_START_TIMEOUT = 60_000;

/** How long the recording ends on the results and the Test Coverage view, in milliseconds. */
const COVERAGE_HOLD = 3500;

/** How many times as fast as it happened the test run plays back in the recording. */
const TEST_RUN_SPEED = 11;

/**
 * Running all of Vapor's tests with code coverage from the Testing view, ending with the results
 * and the Test Coverage view. The test run is sped up in the recording.
 *
 * If a test fails with a toolchain that swiftly manages, swiftly 1.2.0 also prints a detailed
 * RunProgramError, including the whole environment, in the Test Results view. Preparing Vapor
 * runs its tests first and stops if any fail, so this only happens if a test is flaky.
 */
export const runTests: Scenario = {
    name: "runTests",
    asset: "assets/walkthrough/images/runTests.gif",
    project: "vapor",
    sidebarWidth: 235,
    async run({ page, workbench, output }) {
        await workbench.openFile("Tests/VaporTests/ApplicationTests.swift");
        await workbench.waitForIdle();
        await workbench.clearNotifications();
        await workbench.parkPointer();

        await captureRecording(page, output, async recording => {
            await page.waitForTimeout(800);
            await workbench.showViewContainer("Testing");
            await workbench.expandTreeItem("VaporTests");
            await page.waitForTimeout(600);
            await workbench.clickViewAction("Run Tests with Coverage");
            await workbench.parkPointer();
            await recording.fastForward(async () => {
                // The Testing view shows Cancel Test Run while tests run. The extension opens the
                // Test Coverage view as soon as a run ends, unless it couldn't compute coverage.
                const cancel = page
                    .locator(".part.sidebar .action-label[aria-label^='Cancel Test Run']")
                    .first();
                await cancel.waitFor({ state: "visible", timeout: TEST_RUN_START_TIMEOUT });
                await cancel.waitFor({ state: "hidden", timeout: VAPOR_TEST_TIMEOUT });
                await page
                    .locator(".pane-header", { hasText: /Test Coverage/i })
                    .first()
                    .waitFor({ state: "visible", timeout: 30_000 })
                    .catch(() => {
                        throw new Error(
                            "The test run ended without showing code coverage. The Swift " +
                                "extension's log, in logs-runTests, says why after " +
                                '"Failed to compute code coverage".'
                        );
                    });
                await workbench.waitForIdle(VAPOR_TEST_TIMEOUT);
            }, TEST_RUN_SPEED);
            await page.waitForTimeout(2000);
            recording.holdLastFrame(COVERAGE_HOLD);
        });
    },
};
