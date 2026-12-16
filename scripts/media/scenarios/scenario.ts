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

import { ProjectName } from "../projects";
import { Workbench } from "../workbench";

export interface ScenarioContext {
    page: Page;
    workbench: Workbench;
    /** The file to write the capture to. */
    output: string;
    /** The folder of the scenario's project, if it has one, even if VS Code didn't open it. */
    workspace?: string;
    /**
     * Returns the path for a project that the scenario makes in SOURCE_DIR, such as with Create
     * New Project. The project is removed once VS Code has closed.
     */
    reserveSourceFolder(name: string): Promise<string>;
}

/** A single recording or screenshot, and how to set up VS Code for it. */
export interface Scenario {
    name: string;
    /** Where the capture is saved, relative to the repository root. */
    asset: string;
    /** The project to prepare and open, or undefined to start with an empty window. */
    project?: ProjectName;
    /**
     * Starts VS Code with an empty window, without opening the project, for scenarios that open
     * it themselves, such as from the Welcome page.
     */
    startsEmpty?: boolean;
    /**
     * How many device pixels VS Code draws for each CSS pixel, for screenshots that should stay
     * sharp on high-resolution displays. Recordings are always the window's size in CSS pixels.
     */
    deviceScaleFactor?: number;
    /**
     * The width of the sidebar in CSS pixels, to match the capture that this one replaces. With
     * a zoom level, CSS pixels aren't the same size as the window's.
     */
    sidebarWidth?: number;
    /** Settings to add to the ones every capture uses. */
    settings?: Record<string, unknown>;
    /**
     * Built-in extensions to turn off, by identifier, such as ones whose settings would
     * otherwise appear alongside the Swift extension's.
     */
    disabledExtensions?: string[];
    /**
     * The executable product of the project that the scenario runs with the debugger. Before the
     * scenario starts, the run checks that LLDB can launch it, because when LLDB can't, VS Code
     * only shows a dialog partway through the recording.
     */
    debuggedProduct?: string;
    run(context: ScenarioContext): Promise<void>;
}
