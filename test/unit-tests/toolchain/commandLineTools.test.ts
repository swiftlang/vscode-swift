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
import * as filesystem from "@src/utilities/filesystem";
import * as utilities from "@src/utilities/utilities";

import { mockGlobalModule, mockGlobalValue } from "../../MockUtils";

suite("Command Line Tools Unit Tests", () => {
    const mockUtilities = mockGlobalModule(utilities);
    const mockFilesystem = mockGlobalModule(filesystem);
    const mockedPlatform = mockGlobalValue(process, "platform");

    setup(() => {
        mockedPlatform.setValue("darwin");
        mockUtilities.execFile.reset();
        mockFilesystem.pathExists.reset();
    });

    test("returns false when a developer directory is available", async () => {
        mockUtilities.execFile.withArgs("xcode-select", ["-p"]).resolves({
            stdout: "/Library/Developer/CommandLineTools\n",
            stderr: "",
        });
        mockFilesystem.pathExists.withArgs("/Library/Developer/CommandLineTools").resolves(true);

        expect(await isCommandLineToolsMissing()).to.be.false;
    });

    test("returns true when the selected developer directory no longer exists", async () => {
        mockUtilities.execFile.withArgs("xcode-select", ["-p"]).resolves({
            stdout: "/Applications/Uninstalled Xcode.app/Contents/Developer\n",
            stderr: "",
        });
        mockFilesystem.pathExists
            .withArgs("/Applications/Uninstalled Xcode.app/Contents/Developer")
            .resolves(false);

        expect(await isCommandLineToolsMissing()).to.be.true;
    });

    test("returns true when no developer directory is reported", async () => {
        mockUtilities.execFile.withArgs("xcode-select", ["-p"]).resolves({
            stdout: "\n",
            stderr: "",
        });

        expect(await isCommandLineToolsMissing()).to.be.true;
        expect(mockFilesystem.pathExists).to.not.have.been.called;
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
        expect(mockFilesystem.pathExists).to.not.have.been.called;
    });
});
