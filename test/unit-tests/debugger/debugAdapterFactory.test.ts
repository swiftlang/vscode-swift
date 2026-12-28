//===----------------------------------------------------------------------===//
//
// This source file is part of the VS Code Swift open source project
//
// Copyright (c) 2024 the VS Code Swift project authors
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
import * as vscode from "vscode";

import { FolderContext } from "@src/FolderContext";
import { InternalSwiftExtensionApi } from "@src/InternalSwiftExtensionApi";
import { SwiftPackage } from "@src/SwiftPackage";
import { WorkspaceContext } from "@src/WorkspaceContext";
import configuration from "@src/configuration";
import { LaunchConfigType, SWIFT_LAUNCH_CONFIG_TYPE } from "@src/debugger/debugAdapter";
import * as debugAdapter from "@src/debugger/debugAdapter";
import { LLDBDebugConfigurationProvider } from "@src/debugger/debugAdapterFactory";
import * as lldb from "@src/debugger/lldb";
import { SwiftLogger } from "@src/logging/SwiftLogger";
import { BuildFlags } from "@src/toolchain/BuildFlags";
import { SwiftToolchain } from "@src/toolchain/toolchain";
import { Result } from "@src/utilities/result";
import * as shell from "@src/utilities/shell";
import { swiftLibraryPathKey } from "@src/utilities/utilities";
import { Version } from "@src/utilities/version";

import {
    MockedObject,
    instance,
    mockFn,
    mockGlobalModule,
    mockGlobalObject,
    mockGlobalValue,
    mockObject,
} from "../../MockUtils";

import mockFS = require("mock-fs");

suite("LLDBDebugConfigurationProvider Tests", () => {
    let mockExtensionApi: MockedObject<InternalSwiftExtensionApi>;
    let mockWorkspaceContext: MockedObject<WorkspaceContext>;
    let mockToolchain: MockedObject<SwiftToolchain>;
    let mockBuildFlags: MockedObject<BuildFlags>;
    let mockLogger: MockedObject<SwiftLogger>;
    const mockShellUtil = mockGlobalModule(shell);
    const mockDebugAdapter = mockGlobalObject(debugAdapter, "DebugAdapter");
    const mockWindow = mockGlobalObject(vscode, "window");

    setup(() => {
        mockShellUtil.findBinaryInPath.rejects(
            Error("findBinaryInPath() was not correctly mocked for this test.")
        );
        mockShellUtil.findBinaryInPath.withArgs("swiftly").resolves("/path/to/swiftly");
        mockBuildFlags = mockObject<BuildFlags>({ getBuildBinaryPath: mockFn() });
        mockToolchain = mockObject<SwiftToolchain>({
            swiftVersion: new Version(6, 0, 0),
            buildFlags: instance(mockBuildFlags),
            manager: "unknown",
            getDebuggerToolchainInvocation: mockFn(s =>
                s.callsFake((executable: string, args: string[]) => ({
                    command: `/path/to/${executable}`,
                    args,
                }))
            ),
        });
        mockLogger = mockObject<SwiftLogger>({ trace: mockFn(), info: mockFn() });
        mockWorkspaceContext = mockObject<WorkspaceContext>({
            globalToolchain: instance(mockToolchain),
            globalToolchainSwiftVersion: new Version(6, 0, 0),
            logger: instance(mockLogger),
            subscriptions: [],
            folders: [],
        });
        mockExtensionApi = mockObject<InternalSwiftExtensionApi>({
            workspaceContext: instance(mockWorkspaceContext),
            logger: instance(mockLogger),
            withWorkspaceContext: mockFn(s =>
                s.callsFake(async task => task(instance(mockWorkspaceContext)))
            ),
            waitForWorkspaceContext: mockFn(s => s.resolves(instance(mockWorkspaceContext))),
        });
    });

    test("allows specifying a 'pid' in the launch configuration", async () => {
        const configProvider = new LLDBDebugConfigurationProvider(
            "darwin",
            instance(mockExtensionApi)
        );
        const launchConfig = await configProvider.resolveDebugConfigurationWithSubstitutedVariables(
            undefined,
            {
                name: "Test Launch Config",
                type: SWIFT_LAUNCH_CONFIG_TYPE,
                request: "attach",
                pid: 41038,
            }
        );
        expect(launchConfig).to.containSubset({ pid: 41038 });
    });

    test("converts 'pid' property from a string to a number", async () => {
        const configProvider = new LLDBDebugConfigurationProvider(
            "darwin",
            instance(mockExtensionApi)
        );
        const launchConfig = await configProvider.resolveDebugConfigurationWithSubstitutedVariables(
            undefined,
            {
                name: "Test Launch Config",
                type: SWIFT_LAUNCH_CONFIG_TYPE,
                request: "attach",
                pid: "41038",
            }
        );
        expect(launchConfig).to.containSubset({ pid: 41038 });
    });

    test("shows an error when the 'pid' property is a string that isn't a number", async () => {
        // Simulate the user clicking the "Configure" button
        mockWindow.showErrorMessage.resolves("Configure" as any);

        const configProvider = new LLDBDebugConfigurationProvider(
            "darwin",
            instance(mockExtensionApi)
        );
        const launchConfig = await configProvider.resolveDebugConfigurationWithSubstitutedVariables(
            undefined,
            {
                name: "Test Launch Config",
                type: SWIFT_LAUNCH_CONFIG_TYPE,
                request: "attach",
                pid: "not-a-number",
            }
        );
        expect(launchConfig).to.be.null;
    });

    test("shows an error when the 'pid' property isn't a number or string", async () => {
        // Simulate the user clicking the "Configure" button
        mockWindow.showErrorMessage.resolves("Configure" as any);

        const configProvider = new LLDBDebugConfigurationProvider(
            "darwin",
            instance(mockExtensionApi)
        );
        const launchConfig = await configProvider.resolveDebugConfigurationWithSubstitutedVariables(
            undefined,
            {
                name: "Test Launch Config",
                type: SWIFT_LAUNCH_CONFIG_TYPE,
                request: "attach",
                pid: {},
            }
        );
        expect(launchConfig).to.be.null;
    });

    test("sets the 'program' property if a 'target' property is present", async () => {
        mockBuildFlags.getBuildBinaryPath.resolves(
            "/path/to/swift-executable/.build/arm64-apple-macosx/debug/"
        );
        const folder: vscode.WorkspaceFolder = {
            index: 0,
            name: "swift-executable",
            uri: vscode.Uri.file("/path/to/swift-executable"),
        };
        const mockedFolderCtx = mockObject<FolderContext>({
            workspaceContext: instance(mockWorkspaceContext),
            workspaceFolder: folder,
            folder: folder.uri,
            toolchain: instance(mockToolchain),
            relativePath: "./",
        });
        mockWorkspaceContext.folders = [instance(mockedFolderCtx)];
        const configProvider = new LLDBDebugConfigurationProvider(
            "darwin",
            instance(mockExtensionApi)
        );
        const launchConfig = await configProvider.resolveDebugConfigurationWithSubstitutedVariables(
            folder,
            {
                name: "Test Launch Config",
                type: SWIFT_LAUNCH_CONFIG_TYPE,
                request: "launch",
                target: "executable",
            }
        );
        expect(launchConfig)
            .to.have.property("program")
            .that.equalsPath(
                "/path/to/swift-executable/.build/arm64-apple-macosx/debug/executable"
            );
    });

    test("resolves ${binPath} in program path", async () => {
        mockBuildFlags.getBuildBinaryPath.resolves(
            "/path/to/swift-executable/.build/arm64-apple-macosx/debug/"
        );
        const folder: vscode.WorkspaceFolder = {
            index: 0,
            name: "swift-executable",
            uri: vscode.Uri.file("/path/to/swift-executable"),
        };
        const mockedFolderCtx = mockObject<FolderContext>({
            workspaceContext: instance(mockWorkspaceContext),
            workspaceFolder: folder,
            folder: folder.uri,
            toolchain: instance(mockToolchain),
            relativePath: "./",
        });
        mockWorkspaceContext.folders = [instance(mockedFolderCtx)];
        const configProvider = new LLDBDebugConfigurationProvider(
            "darwin",
            instance(mockExtensionApi)
        );
        const launchConfig = await configProvider.resolveDebugConfigurationWithSubstitutedVariables(
            folder,
            {
                name: "Test Launch Config",
                type: SWIFT_LAUNCH_CONFIG_TYPE,
                request: "launch",
                program: "/path/to/swift-executable/${binPath}/executable",
            }
        );
        expect(launchConfig)
            .to.have.property("program")
            .that.equalsPath(
                "/path/to/swift-executable/.build/arm64-apple-macosx/debug/executable"
            );
    });

    test("uses 'cwd' to find folder context when folder is undefined in multi-root workspace", async () => {
        mockBuildFlags.getBuildBinaryPath.resolves(
            "/path/to/swift-executable/.build/arm64-apple-macosx/debug/"
        );
        const folder: vscode.WorkspaceFolder = {
            index: 0,
            name: "swift-executable",
            uri: vscode.Uri.file("/path/to/swift-executable"),
        };
        const mockedFolderCtx = mockObject<FolderContext>({
            workspaceContext: instance(mockWorkspaceContext),
            workspaceFolder: folder,
            folder: folder.uri,
            toolchain: instance(mockToolchain),
            relativePath: "./",
        });
        mockWorkspaceContext.folders = [instance(mockedFolderCtx)];
        const configProvider = new LLDBDebugConfigurationProvider(
            "darwin",
            instance(mockExtensionApi)
        );
        const launchConfig = await configProvider.resolveDebugConfigurationWithSubstitutedVariables(
            undefined,
            {
                name: "Test Launch Config",
                type: SWIFT_LAUNCH_CONFIG_TYPE,
                request: "launch",
                target: "executable",
                cwd: "/path/to/swift-executable",
            }
        );
        expect(launchConfig)
            .to.have.property("program")
            .that.equalsPath(
                "/path/to/swift-executable/.build/arm64-apple-macosx/debug/executable"
            );
    });

    suite("multiple packages in the same workspace folder", () => {
        const workspaceFolder: vscode.WorkspaceFolder = {
            index: 0,
            name: "workspace",
            uri: vscode.Uri.file("/workspace"),
        };

        function addPackage(folder: string, executables: string[], buildPath: string = ".build") {
            const buildFlags = mockObject<BuildFlags>({
                getBuildBinaryPath: mockFn(s =>
                    s.callsFake(async (folderPath: string) =>
                        path.join(folderPath, buildPath, "debug")
                    )
                ),
            });
            const toolchain = mockObject<SwiftToolchain>({
                swiftVersion: new Version(6, 0, 0),
                buildFlags: instance(buildFlags),
                getDebuggerToolchainInvocation: mockFn(s =>
                    s.returns({ command: `${folder}/lldb-dap`, args: [] })
                ),
            });
            const swiftPackage = mockObject<SwiftPackage>({
                executableProducts: Promise.resolve(
                    executables.map(name => ({ name, targets: [name], type: { executable: null } }))
                ),
            });
            mockWorkspaceContext.folders.push(
                instance(
                    mockObject<FolderContext>({
                        workspaceContext: instance(mockWorkspaceContext),
                        workspaceFolder,
                        folder: vscode.Uri.file(folder),
                        toolchain: instance(toolchain),
                        swiftPackage: instance(swiftPackage),
                    })
                )
            );
        }

        async function resolve(
            folder: vscode.WorkspaceFolder | undefined,
            config: { target?: string; program?: string; cwd?: string }
        ) {
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            return await configProvider.resolveDebugConfigurationWithSubstitutedVariables(folder, {
                name: "Test Launch Config",
                type: SWIFT_LAUNCH_CONFIG_TYPE,
                request: "launch",
                ...config,
            });
        }

        setup(() => {
            mockDebugAdapter.getLaunchConfigType.returns(LaunchConfigType.LLDB_DAP);
        });

        test("uses the package that contains 'cwd'", async () => {
            addPackage("/workspace/client", ["client"]);
            addPackage("/workspace/server", ["server"]);

            const launchConfig = await resolve(workspaceFolder, {
                target: "server",
                cwd: "/workspace/server",
            });

            expect(launchConfig)
                .to.have.property("program")
                .that.equalsPath("/workspace/server/.build/debug/server");
            expect(launchConfig)
                .to.have.property("debugAdapterExecutable")
                .that.equalsPath("/workspace/server/lldb-dap");
        });

        test("uses the package that contains 'cwd' when folder is undefined", async () => {
            addPackage("/workspace/client", ["client"]);
            addPackage("/workspace/server", ["server"]);

            const launchConfig = await resolve(undefined, {
                target: "server",
                cwd: "/workspace/server",
            });

            expect(launchConfig)
                .to.have.property("program")
                .that.equalsPath("/workspace/server/.build/debug/server");
        });

        test("uses the innermost package when both packages have the target", async () => {
            addPackage("/workspace", ["tool"]);
            addPackage("/workspace/nested", ["tool"]);

            const launchConfig = await resolve(workspaceFolder, {
                target: "tool",
                cwd: "/workspace/nested/Resources",
            });

            expect(launchConfig)
                .to.have.property("program")
                .that.equalsPath("/workspace/nested/.build/debug/tool");
        });

        test("uses the package with the target when 'cwd' is inside another package", async () => {
            addPackage("/workspace", ["tool"]);
            addPackage("/workspace/example", ["example"]);

            const launchConfig = await resolve(workspaceFolder, {
                target: "tool",
                cwd: "/workspace/example",
            });

            expect(launchConfig)
                .to.have.property("program")
                .that.equalsPath("/workspace/.build/debug/tool");
        });

        test("uses the package with the target when there is no 'cwd'", async () => {
            addPackage("/workspace/client", ["client"]);
            addPackage("/workspace/server", ["server"]);

            const launchConfig = await resolve(workspaceFolder, { target: "server" });

            expect(launchConfig)
                .to.have.property("program")
                .that.equalsPath("/workspace/server/.build/debug/server");
        });

        test("resolves ${binPath} using the package that contains 'cwd'", async () => {
            addPackage("/workspace/client", ["client"]);
            addPackage("/workspace/server", ["server"], ".custom");

            const launchConfig = await resolve(workspaceFolder, {
                program: "/workspace/server/${binPath}/server",
                cwd: "/workspace/server",
            });

            expect(launchConfig)
                .to.have.property("program")
                .that.equalsPath("/workspace/server/.custom/debug/server");
        });
    });

    suite("CodeLLDB selected in settings", () => {
        let mockLldbConfiguration: MockedObject<vscode.WorkspaceConfiguration>;
        const mockLLDB = mockGlobalModule(lldb);
        const mockDebuggerConfig = mockGlobalObject(configuration, "debugger");
        const mockWorkspace = mockGlobalObject(vscode, "workspace");
        const mockExtensions = mockGlobalObject(vscode, "extensions");
        const mockCommands = mockGlobalObject(vscode, "commands");

        setup(() => {
            mockExtensions.getExtension.returns(mockObject<vscode.Extension<unknown>>({}));
            mockLldbConfiguration = mockObject<vscode.WorkspaceConfiguration>({
                get: mockFn(s => {
                    s.withArgs("library").returns("/path/to/liblldb.dyLib");
                    s.withArgs("launch.expressions").returns("native");
                    // Add defaults for swift configuration properties
                    s.withArgs("path").returns("");
                    s.withArgs("runtimePath").returns("");
                    s.withArgs("swiftEnvironmentVariables").returns({});
                    // Default fallback
                    s.returns(undefined);
                }),
                update: mockFn(),
            });
            mockWorkspace.getConfiguration.returns(instance(mockLldbConfiguration));
            mockLLDB.updateLaunchConfigForCI.returnsArg(0);
            mockLLDB.getLLDBLibPath.resolves(Result.makeSuccess("/path/to/liblldb.dyLib"));
            mockDebuggerConfig.setupCodeLLDB = "prompt";
            mockDebugAdapter.getLaunchConfigType.returns(LaunchConfigType.CODE_LLDB);
        });

        test("returns a launch configuration that uses CodeLLDB as the debug adapter", async () => {
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                });
            expect(launchConfig).to.containSubset({ type: LaunchConfigType.CODE_LLDB });
        });

        test("prompts the user to install CodeLLDB if it isn't found", async () => {
            mockExtensions.getExtension.returns(undefined);
            mockWindow.showErrorMessage.resolves("Install CodeLLDB" as any);
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            await expect(
                configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                })
            ).to.eventually.not.be.undefined;
            expect(mockCommands.executeCommand).to.have.been.calledWith(
                "workbench.extensions.installExtension",
                "vadimcn.vscode-lldb"
            );
        });

        test("prompts the user to update CodeLLDB settings if they aren't configured yet", async () => {
            mockLldbConfiguration.get.withArgs("library").returns(undefined);
            mockWindow.showInformationMessage.resolves("Global" as any);
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            await expect(
                configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                })
            ).to.eventually.not.be.undefined;
            expect(mockWindow.showInformationMessage).to.have.been.calledOnce;
            expect(mockLldbConfiguration.update).to.have.been.calledWith(
                "library",
                "/path/to/liblldb.dyLib"
            );
        });

        test("swiftly-managed toolchain uses CodeLLDB path and does not set debug adapter executable", async () => {
            mockToolchain.manager = "swiftly";
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                });
            expect(launchConfig).to.containSubset({ type: LaunchConfigType.CODE_LLDB });
            expect(launchConfig).to.not.have.property("debugAdapterExecutable");
        });

        test("avoids prompting the user about CodeLLDB if requested in settings", async () => {
            mockDebuggerConfig.setupCodeLLDB = "alwaysUpdateGlobal";
            mockLldbConfiguration.get.withArgs("library").returns(undefined);
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            await expect(
                configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                })
            ).to.eventually.be.an("object");
            expect(mockWindow.showInformationMessage).to.not.have.been.called;
            expect(mockLldbConfiguration.update).to.have.been.calledWith(
                "library",
                "/path/to/liblldb.dyLib"
            );
        });
    });

    suite("lldb-dap selected in settings", () => {
        const mockDebuggerConfig = mockGlobalValue(configuration, "debugger");
        const mockRuntimePath = mockGlobalValue(configuration, "runtimePath");
        const mockProcessEnv = mockGlobalValue(process, "env");

        setup(() => {
            mockDebugAdapter.getLaunchConfigType.returns(LaunchConfigType.LLDB_DAP);
            mockFS({});
        });

        teardown(() => {
            mockFS.restore();
        });

        test("returns a launch configuration that uses lldb-dap as the debug adapter", async () => {
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                });
            expect(launchConfig).to.containSubset({
                type: LaunchConfigType.LLDB_DAP,
                debugAdapterExecutable: "/path/to/lldb-dap",
                debugAdapterArgs: [],
            });
        });

        test("fails if the custom path to lldb-dap could not be found", async () => {
            mockDebuggerConfig.setValue({
                customDebugAdapterPath: "/missing/lldb-dap",
            } as typeof configuration.debugger);
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            await expect(
                configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                })
            ).to.eventually.be.undefined;
            expect(mockWindow.showErrorMessage).to.have.been.calledOnce;
        });

        test("modifies program to add file extension on Windows", async () => {
            const configProvider = new LLDBDebugConfigurationProvider(
                "win32",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                });
            expect(launchConfig).to.containSubset({
                program: "${workspaceFolder}/.build/debug/executable.exe",
            });
        });

        test("does not modify program on Windows if file extension is already present", async () => {
            const configProvider = new LLDBDebugConfigurationProvider(
                "win32",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable.exe",
                });
            expect(launchConfig).to.containSubset({
                program: "${workspaceFolder}/.build/debug/executable.exe",
            });
        });

        test("does not modify program on macOS", async () => {
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                });
            expect(launchConfig).to.containSubset({
                program: "${workspaceFolder}/.build/debug/executable",
            });
        });

        test("does not modify program on Linux", async () => {
            const configProvider = new LLDBDebugConfigurationProvider(
                "linux",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                });
            expect(launchConfig).to.containSubset({
                program: "${workspaceFolder}/.build/debug/executable",
            });
        });

        test("should convert environment variables to string[] format when using lldb-dap", async () => {
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                    env: {
                        VAR1: "value1",
                        VAR2: "value2",
                    },
                });
            expect(launchConfig)
                .to.have.property("env")
                .that.deep.equals(["VAR1=value1", "VAR2=value2"]);
        });

        test("should leave env undefined when environment variables are undefined and using lldb-dap", async () => {
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "${workspaceFolder}/.build/debug/executable",
                });
            expect(launchConfig).to.not.have.property("env");
        });

        test("should convert empty environment variables when using lldb-dap", async () => {
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    name: "Test Launch",
                    program: "/path/to/some/program",
                    env: {},
                });

            expect(launchConfig).to.have.property("env").that.deep.equals([]);
        });

        test("should keep launch environment variables when swift.runtimePath is set", async () => {
            const libraryPathKey = swiftLibraryPathKey();
            mockRuntimePath.setValue("/path/to/runtime");
            mockProcessEnv.setValue({ [libraryPathKey]: "/existing/lib" });
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    name: "Test Launch",
                    program: "/path/to/some/program",
                    env: { VAR1: "value1" },
                });

            expect(launchConfig)
                .to.have.property("env")
                .that.deep.equals([
                    `${libraryPathKey}=/path/to/runtime${path.delimiter}/existing/lib`,
                    "VAR1=value1",
                ]);
        });

        test("should handle a large number of environment variables when using lldb-dap", async () => {
            // Create 1000 environment variables
            const env: { [key: string]: string } = {};
            for (let i = 0; i < 1000; i++) {
                env[`VAR${i}`] = `value${i}`;
            }
            const configProvider = new LLDBDebugConfigurationProvider(
                "darwin",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    name: "Test Launch",
                    program: "/path/to/some/program",
                    env,
                });

            // Verify that all 1000 environment variables are properly converted
            const expectedEnv = Array.from({ length: 1000 }, (_, i) => `VAR${i}=value${i}`);
            expect(launchConfig).to.have.property("env").that.deep.equals(expectedEnv);
        });
    });

    suite("swiftly-managed toolchain", () => {
        const mockDebuggerConfig = mockGlobalValue(configuration, "debugger");

        setup(() => {
            mockDebugAdapter.getLaunchConfigType.returns(LaunchConfigType.LLDB_DAP);
            (mockToolchain as any).getDebuggerToolchainInvocation = mockFn(s =>
                s
                    .withArgs("lldb-dap", [])
                    .returns({ command: "swiftly", args: ["run", "lldb-dap"] })
            );
            mockFS({});
            mockToolchain.manager = "swiftly";
        });

        teardown(() => {
            mockFS.restore();
        });

        test("uses lldb-dap launch type with swiftly as the runtime executable", async () => {
            const configProvider = new LLDBDebugConfigurationProvider(
                "linux",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "/home/user/myproject/.build/debug/MyApp",
                });
            expect(launchConfig).to.containSubset({
                type: LaunchConfigType.LLDB_DAP,
                debugAdapterExecutable: "/path/to/swiftly",
                debugAdapterArgs: ["run", "lldb-dap"],
            });
        });

        test("does not check the filesystem for toolchain-provided lldb-dap", async () => {
            mockFS({});
            const configProvider = new LLDBDebugConfigurationProvider(
                "linux",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "/home/user/myproject/.build/debug/MyApp",
                });
            expect(launchConfig).to.containSubset({
                debugAdapterExecutable: "/path/to/swiftly",
                debugAdapterArgs: ["run", "lldb-dap"],
            });
            expect(mockWindow.showErrorMessage).to.not.have.been.called;
        });

        test("uses custom debug adapter path when configured", async () => {
            const customPath = "/custom/lldb-dap";
            mockDebuggerConfig.setValue({
                customDebugAdapterPath: customPath,
            } as typeof configuration.debugger);
            mockFS({
                [customPath]: mockFS.file({ content: "", mode: 0o770 }),
            });
            const configProvider = new LLDBDebugConfigurationProvider(
                "linux",
                instance(mockExtensionApi)
            );
            const launchConfig =
                await configProvider.resolveDebugConfigurationWithSubstitutedVariables(undefined, {
                    name: "Test Launch Config",
                    type: SWIFT_LAUNCH_CONFIG_TYPE,
                    request: "launch",
                    program: "/home/user/myproject/.build/debug/MyApp",
                });
            expect(launchConfig).to.containSubset({
                type: LaunchConfigType.LLDB_DAP,
                debugAdapterExecutable: customPath,
            });
            expect(launchConfig).to.not.have.property("debugAdapterArgs");
        });
    });

    test("debugs with the toolchain of the supplied folder", async () => {
        const debugAdapterPath = "/path/to/lldb-dap";
        mockDebugAdapter.getLaunchConfigType.returns(LaunchConfigType.LLDB_DAP);
        mockFS({});
        mockToolchain = mockObject<SwiftToolchain>({
            swiftVersion: new Version(5, 10, 0),
            manager: "unknown",
            getDebuggerToolchainInvocation: mockFn(s =>
                s.withArgs("lldb-dap", []).returns({ command: debugAdapterPath, args: [] })
            ),
        });
        const mockFolder = mockObject<FolderContext>({
            isRootFolder: false,
            folder: vscode.Uri.file("/folder"),
            workspaceFolder: {
                uri: vscode.Uri.file("/folder"),
                name: "folder",
                index: 1,
            },
            toolchain: instance(mockToolchain),
        });
        mockWorkspaceContext.folders.push(instance(mockFolder));
        const configProvider = new LLDBDebugConfigurationProvider(
            "darwin",
            instance(mockExtensionApi)
        );
        const launchConfig = await configProvider.resolveDebugConfigurationWithSubstitutedVariables(
            {
                uri: vscode.Uri.file("/folder"),
                name: "folder",
                index: 1,
            },
            {
                name: "Test Launch Config",
                type: SWIFT_LAUNCH_CONFIG_TYPE,
                request: "launch",
                program: "${workspaceFolder}/.build/debug/executable",
            }
        );
        expect(launchConfig).to.containSubset({
            debugAdapterExecutable: debugAdapterPath,
            debugAdapterArgs: [],
        });
    });
});
