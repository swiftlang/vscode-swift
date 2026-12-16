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

import { isCommandLineToolsMissing } from "@src/toolchain/commandLineTools";
import * as utilities from "@src/utilities/utilities";

import { mockGlobalModule, mockGlobalValue } from "../../MockUtils";

suite("Command Line Tools Unit Tests", () => {
    const mockUtilities = mockGlobalModule(utilities);
    const mockedPlatform = mockGlobalValue(process, "platform");

    setup(() => {
        mockedPlatform.setValue("darwin");
        mockUtilities.execFile.reset();
    });

    test("returns false when a developer directory is available", async () => {
        mockUtilities.execFile.withArgs("xcode-select", ["-p"]).resolves({
            stdout: "/Library/Developer/CommandLineTools\n",
            stderr: "",
        });

        expect(await isCommandLineToolsMissing()).to.be.false;
    });

    test("returns true when no developer directory is available", async () => {
        mockUtilities.execFile
            .withArgs("xcode-select", ["-p"])
            .rejects(new Error("xcode-select: error: unable to get active developer directory"));

        expect(await isCommandLineToolsMissing()).to.be.true;
    });

    test("returns false without checking on platforms other than macOS", async () => {
        mockedPlatform.setValue("linux");

        expect(await isCommandLineToolsMissing()).to.be.false;
        expect(mockUtilities.execFile).to.not.have.been.called;
    });
});
