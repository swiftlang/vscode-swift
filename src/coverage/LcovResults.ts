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
import * as asyncfs from "fs/promises";
import * as lcov from "lcov-parse";
import * as path from "path";
import { Writable } from "stream";
import { promisify } from "util";
import * as vscode from "vscode";

import { FolderContext } from "../FolderContext";
import { TargetType } from "../SwiftPackage";
import { TestKind } from "../TestExplorer/TestKind";
import { TestLibrary } from "../TestExplorer/TestRunner";
import configuration from "../configuration";
import { TestingConfigurationFactory, effectiveBuildSystem } from "../debugger/buildConfig";
import { BuildFlags } from "../toolchain/BuildFlags";
import { fileExists } from "../utilities/filesystem";
import { DisposableFileCollection, TemporaryFolder } from "../utilities/tempFolder";
import {
    execFileStreamOutput,
    getErrorDescription,
    regexEscapedString,
} from "../utilities/utilities";

interface CodeCovFile {
    testLibrary: TestLibrary;
    path: string;
}

/**
 * Builds the positional binary arguments for `llvm-cov export`.
 *
 * `llvm-cov` only treats the first positional argument as an instrumented
 * binary; every subsequent binary must be introduced with `-object` or it is
 * silently interpreted as a source-file filter. This matters when the
 * swiftbuild build system produces one test binary per target.
 */
export function llvmCovObjectArguments(binaries: string[]): string[] {
    const [first, ...rest] = binaries;
    if (!first) {
        return [];
    }
    return [first, ...rest.flatMap(binary => ["-object", binary])];
}

/**
 * Returns the path of the shared library that contains a test target's tests, and the code they
 * test, when the swiftbuild build system builds them into one, or undefined if it doesn't.
 *
 * On Linux, swiftbuild builds each test target as a small `<target>-test-runner` executable that
 * loads `<target>.so`. `llvm-cov` only reads coverage mappings from the binaries it's given, so
 * without the shared library it finds nothing but the runner's generated entry point.
 */
export function swiftbuildTestLibraryPath(
    testExecutable: string,
    targetName: string,
    platform: NodeJS.Platform = process.platform
): string | undefined {
    if (platform !== "linux") {
        return undefined;
    }
    return path.join(path.dirname(testExecutable), `${targetName}.so`);
}

/**
 * Builds the value for `llvm-cov --ignore-filename-regex` that matches any of
 * the provided paths.
 *
 * Each path is escaped so that regular expression metacharacters that are valid
 * in file system paths, such as the parentheses in `Dropbox (Personal)`, are
 * matched literally.
 */
export function llvmCovIgnoreFilenameRegex(paths: string[]): string {
    return paths.map(p => regexEscapedString(p)).join("|");
}

/**
 * Adds a test target's shared library to the binaries to report coverage for, if it has one.
 * `llvm-cov` fails if a binary it's given doesn't exist, so the library is only added if it does.
 */
async function addTestLibrary(binaries: Set<string>, testExecutable: string, targetName: string) {
    const library = swiftbuildTestLibraryPath(testExecutable, targetName);
    if (library !== undefined && (await fileExists(library))) {
        binaries.add(library);
    }
}

export class TestCoverage {
    private lcovFiles: CodeCovFile[] = [];
    private _lcovTmpFiles?: DisposableFileCollection;
    private _lcovTmpFilesInit?: Promise<DisposableFileCollection>;
    private coverageDetails = new Map<vscode.Uri, vscode.FileCoverageDetail[]>();

    constructor(private folderContext: FolderContext) {}

    /**
     * Returns coverage information for the suppplied URI.
     */
    public loadDetailedCoverage(uri: vscode.Uri) {
        return this.coverageDetails.get(uri) || [];
    }

    /**
     * Captures the coverage data after an individual test binary has been run.
     * After the test run completes then the coverage is merged.
     */
    public async captureCoverage(testLibrary: TestLibrary) {
        const buildDirectory = BuildFlags.buildDirectoryFromWorkspacePath(
            this.folderContext.folder.fsPath,
            true
        );
        const result = await asyncfs.readFile(`${buildDirectory}/debug/codecov/default.profdata`);
        const filename = (await this.lcovTmpFiles()).file(testLibrary, "profdata");
        await asyncfs.writeFile(filename, result);
        this.lcovFiles.push({ testLibrary, path: filename });
    }

    /**
     * Once all test binaries have been run compute the coverage information and
     * associate it with the test run.
     */
    async computeCoverage(testRun: vscode.TestRun) {
        const lcovFiles = await this.computeLCOVCoverage();
        if (lcovFiles.length > 0) {
            for (const sourceFileCoverage of lcovFiles) {
                const uri = vscode.Uri.file(sourceFileCoverage.file);
                const detailedCoverage: vscode.FileCoverageDetail[] = [];
                for (const lineCoverage of sourceFileCoverage.lines.details) {
                    const statementCoverage = new vscode.StatementCoverage(
                        lineCoverage.hit,
                        new vscode.Position(lineCoverage.line - 1, 0)
                    );
                    detailedCoverage.push(statementCoverage);
                }

                const coverage = vscode.FileCoverage.fromDetails(uri, detailedCoverage);
                testRun.addCoverage(coverage);
                this.coverageDetails.set(uri, detailedCoverage);
            }
        }
        await this._lcovTmpFiles?.dispose();
    }

    /**
     * Merges multiple `.profdata` files into a single `.profdata` file.
     */
    private async mergeProfdata(profDataFiles: string[]) {
        const filename = (await this.lcovTmpFiles()).file("merged", "profdata");
        const toolchain = this.folderContext.toolchain;
        const inv = toolchain.getToolchainInvocation("llvm-profdata", [
            "merge",
            "-sparse",
            "-o",
            filename,
            ...profDataFiles,
        ]);
        await execFileStreamOutput(
            inv.command,
            inv.args,
            null,
            null,
            null,
            {
                env: process.env,
                maxBuffer: 16 * 1024 * 1024,
            },
            this.folderContext
        );

        return filename;
    }

    private async computeLCOVCoverage(): Promise<lcov.LcovFile[]> {
        if (this.lcovFiles.length === 0) {
            return [];
        }

        try {
            // Merge all the profdata files from each test binary.
            const mergedProfileFile = await this.mergeProfdata(
                this.lcovFiles.map(({ path }) => path)
            );

            // Then export to the final lcov file that
            // can be processed and fed to VS Code.
            const lcovData = await this.exportProfdata(
                this.lcovFiles.map(({ testLibrary }) => testLibrary),
                mergedProfileFile
            );

            return await this.loadLcov(lcovData.toString("utf8"));
        } catch (error) {
            this.folderContext.logger.error(
                `Failed to compute code coverage: ${getErrorDescription(error)}`,
                { label: this.folderContext.name }
            );
            return [];
        }
    }

    /**
     * Exports a `.profdata` file using `llvm-cov export`, returning the result as a `Buffer`.
     */
    private async exportProfdata(types: TestLibrary[], mergedProfileFile: string): Promise<Buffer> {
        const allBuildArgs = [
            ...configuration.buildArguments,
            ...configuration.folder(this.folderContext.workspaceFolder).additionalTestArguments,
        ];
        const buildSystem = effectiveBuildSystem(this.folderContext.swiftVersion, allBuildArgs);

        const coveredBinaries =
            buildSystem === "swiftbuild"
                ? await this.swiftbuildCoveredBinaries(types)
                : await this.nativeCoveredBinaries(types);

        let buffer = Buffer.alloc(0);
        const writableStream = new Writable({
            write(chunk, _encoding, callback) {
                buffer = Buffer.concat([buffer, chunk]);
                callback();
            },
        });

        const llvmCovInv = this.folderContext.toolchain.getToolchainInvocation("llvm-cov", [
            "export",
            "--format",
            "lcov",
            ...llvmCovObjectArguments(coveredBinaries),
            `--ignore-filename-regex=${await this.ignoredFilenamesRegex()}`,
            `--instr-profile=${mergedProfileFile}`,
        ]);
        await execFileStreamOutput(
            llvmCovInv.command,
            llvmCovInv.args,
            writableStream,
            writableStream,
            null,
            {
                env: { ...process.env, ...configuration.swiftEnvironmentVariables },
                maxBuffer: 16 * 1024 * 1024,
            },
            this.folderContext
        );

        return buffer;
    }

    // Collects coverage binary paths for the native build system (one binary per package).
    private async nativeCoveredBinaries(types: TestLibrary[]): Promise<string[]> {
        const coveredBinaries = new Set<string>();
        if (types.includes(TestLibrary.xctest)) {
            let xcTestBinary = await TestingConfigurationFactory.testExecutableOutputPath(
                this.folderContext,
                TestKind.coverage,
                TestLibrary.xctest
            );
            if (process.platform === "darwin") {
                const packageName = await this.folderContext.swiftPackage.name;
                xcTestBinary += `/Contents/MacOS/${packageName}PackageTests`;
            }
            coveredBinaries.add(xcTestBinary);
        }

        if (types.includes(TestLibrary.swiftTesting)) {
            const swiftTestBinary = await TestingConfigurationFactory.testExecutableOutputPath(
                this.folderContext,
                TestKind.coverage,
                TestLibrary.swiftTesting
            );
            coveredBinaries.add(swiftTestBinary);
        }

        return [...coveredBinaries];
    }

    // Collects coverage binary paths for the swiftbuild build system (one binary per test target).
    private async swiftbuildCoveredBinaries(types: TestLibrary[]): Promise<string[]> {
        const testTargets = await this.folderContext.swiftPackage.getTargets(TargetType.test);
        const coveredBinaries = new Set<string>();

        for (const target of testTargets) {
            if (types.includes(TestLibrary.xctest)) {
                let xcTestBinary = await TestingConfigurationFactory.testExecutableOutputPath(
                    this.folderContext,
                    TestKind.coverage,
                    TestLibrary.xctest,
                    target.name
                );
                if (process.platform === "darwin") {
                    xcTestBinary += `/Contents/MacOS/${target.name}`;
                }
                coveredBinaries.add(xcTestBinary);
                await addTestLibrary(coveredBinaries, xcTestBinary, target.name);
            }

            if (types.includes(TestLibrary.swiftTesting)) {
                const swiftTestBinary = await TestingConfigurationFactory.testExecutableOutputPath(
                    this.folderContext,
                    TestKind.coverage,
                    TestLibrary.swiftTesting,
                    target.name
                );
                coveredBinaries.add(swiftTestBinary);
                await addTestLibrary(coveredBinaries, swiftTestBinary, target.name);
            }
        }

        return [...coveredBinaries];
    }

    /**
     * Lazily creates (once) and returns the disposable file collection used for LCOV processing.
     * Safe against concurrent callers.
     */
    private async lcovTmpFiles(): Promise<DisposableFileCollection> {
        if (this._lcovTmpFiles) {
            return this._lcovTmpFiles;
        }

        // Use an internal promise to avoid duplicate folder creation in concurrent calls.
        if (!this._lcovTmpFilesInit) {
            this._lcovTmpFilesInit = (async () => {
                const tempFolder = await TemporaryFolder.create();
                this._lcovTmpFiles = tempFolder.createDisposableFileCollection();
                return this._lcovTmpFiles;
            })();
        }

        return (await this._lcovTmpFilesInit)!;
    }

    /**
     * Constructs a string containing all the paths to exclude from the code coverage report.
     * This should exclude everything in the `.build` folder as well as all the test targets.
     */
    private async ignoredFilenamesRegex(): Promise<string> {
        const basePath = this.folderContext.folder.path;
        const buildFolder = path.join(basePath, ".build");
        const snippetsFolder = path.join(basePath, "Snippets");
        const pluginsFolder = path.join(basePath, "Plugins");
        const testTargets = (await this.folderContext.swiftPackage.getTargets(TargetType.test)).map(
            target => path.join(basePath, target.path)
        );

        const excluded = configuration.excludeFromCodeCoverage.map(target =>
            path.isAbsolute(target) ? target : path.join(basePath, target)
        );

        return llvmCovIgnoreFilenameRegex([
            buildFolder,
            snippetsFolder,
            pluginsFolder,
            ...testTargets,
            ...excluded,
        ]);
    }

    private async loadLcov(lcovContents: string): Promise<lcov.LcovFile[]> {
        return promisify(lcov.source)(lcovContents).then(value => value ?? []);
    }
}
