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
import { createNewProject } from "./createNewProject";
import { debugExecutable } from "./debugExecutable";
import { disableInlayHints } from "./disableInlayHints";
import { openProject } from "./openProject";
import { previewDocumentation } from "./previewDocumentation";
import { projectPanel } from "./projectPanel";
import { runExecutable } from "./runExecutable";
import { runSwiftExecutable } from "./runSwiftExecutable";
import { runTests } from "./runTests";
import { Scenario } from "./scenario";
import { settings } from "./settings";
import { toolchainInfo } from "./toolchainInfo";

// createNewProject needs ~/swift to be empty, because its folder picker shows it, so it comes
// first. disableInlayHints changes hello-world's source file while it runs, so it comes after
// the other scenarios that use hello-world. Vapor's tests take the longest to prepare and run,
// so they come last.
export const scenarios: Scenario[] = [
    createNewProject,
    settings,
    openProject,
    runExecutable,
    runSwiftExecutable,
    debugExecutable,
    toolchainInfo,
    disableInlayHints,
    previewDocumentation,
    projectPanel,
    runTests,
];
