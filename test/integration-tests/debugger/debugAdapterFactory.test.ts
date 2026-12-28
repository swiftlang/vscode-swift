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
import { expect } from "chai";
import * as path from "path";

import { InternalSwiftExtensionApi } from "@src/InternalSwiftExtensionApi";
import { SWIFT_LAUNCH_CONFIG_TYPE } from "@src/debugger/debugAdapter";
import { LLDBDebugConfigurationProvider } from "@src/debugger/debugAdapterFactory";

import { testAssetPath } from "../../fixtures";
import { tag } from "../../tags";
import { activateExtensionForSuite, getRootWorkspaceFolder } from "../utilities/testutilities";

tag("medium").suite("LLDBDebugConfigurationProvider Test Suite", () => {
    let api: InternalSwiftExtensionApi;

    activateExtensionForSuite({
        async setup(extensionApi) {
            api = extensionApi;
        },
        // Both packages are in the same workspace folder
        testAssets: ["defaultPackage", "targets"],
        requiresDebugger: true,
    });

    for (const { asset, target } of [
        { asset: "defaultPackage", target: "PackageExe" },
        { asset: "targets", target: "ExecutableTarget" },
    ]) {
        test(`Finds the program for a target in ${asset}`, async () => {
            const provider = new LLDBDebugConfigurationProvider(process.platform, api);

            const config = await provider.resolveDebugConfigurationWithSubstitutedVariables(
                getRootWorkspaceFolder(),
                {
                    name: `Debug ${target} (${asset})`,
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    target,
                    configuration: "debug",
                    cwd: testAssetPath(asset),
                }
            );

            const program: string = config?.program;
            expect(path.parse(program).name).to.equal(target);
            expect(path.relative(testAssetPath(asset), program)).to.match(/^\.build/);
        });
    }
});
