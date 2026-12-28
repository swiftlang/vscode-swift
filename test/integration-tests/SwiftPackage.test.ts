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
import { afterEach } from "mocha";

import { FolderContext } from "@src/FolderContext";
import { SwiftPackage } from "@src/SwiftPackage";
import { FolderOperation, WorkspaceContext } from "@src/WorkspaceContext";
import { Version } from "@src/utilities/version";

import { tag } from "../tags";
import { activateExtensionForSuite, updateSettings } from "./utilities/testutilities";

import assert = require("assert");

tag("medium").suite("SwiftPackage Test Suite", function () {
    let swiftPackage: SwiftPackage;

    function getFolderContext(ctx: WorkspaceContext, asset: string): FolderContext {
        const folders = ctx.folders.filter(folder => folder.name.endsWith(asset));
        if (folders.length === 0) {
            throw new Error(`Test asset folder ${asset} not found`);
        }
        return folders[0];
    }

    afterEach(() => {
        if (swiftPackage) {
            swiftPackage.dispose();
        }
    });

    suite("empty-folder", () => {
        const asset = "empty-folder";

        activateExtensionForSuite({
            async setup(api) {
                const ctx = await api.waitForWorkspaceContext();
                swiftPackage = getFolderContext(ctx, asset).swiftPackage;
            },
            testAssets: [asset],
        });

        test("No package", async () => {
            assert.strictEqual(await swiftPackage.foundPackage, false);
        });
    });

    suite("invalid-package", () => {
        const asset = "invalid-package";

        activateExtensionForSuite({
            async setup(api) {
                const ctx = await api.waitForWorkspaceContext();
                swiftPackage = getFolderContext(ctx, asset).swiftPackage;
            },
            testAssets: [asset],
        });

        test("Invalid Package", async () => {
            assert.strictEqual(await swiftPackage.foundPackage, true);
            assert.strictEqual(await swiftPackage.isValid, false);
        });
    });

    suite("package2", () => {
        const asset = "package2";
        let folderContext: FolderContext;

        activateExtensionForSuite({
            async setup(api) {
                const ctx = await api.waitForWorkspaceContext();
                folderContext = getFolderContext(ctx, asset);
                swiftPackage = folderContext.swiftPackage;
            },
            testAssets: [asset],
        });

        test("Library Package", async () => {
            assert.strictEqual(await swiftPackage.isValid, true);
            assert.strictEqual((await swiftPackage.libraryProducts).length, 1);
            assert.strictEqual((await swiftPackage.libraryProducts)[0].name, "package2");
            assert.strictEqual((await swiftPackage.dependencies).length, 0);
            assert.strictEqual((await swiftPackage.targets).length, 2);
        });

        test("Disabled SwiftPM integration returns undefined package", async () => {
            await swiftPackage.reload(folderContext, true);

            assert.strictEqual(await swiftPackage.isValid, false);
            assert.strictEqual(await swiftPackage.foundPackage, false);
            assert.strictEqual((await swiftPackage.executableProducts).length, 0);
            assert.strictEqual((await swiftPackage.libraryProducts).length, 0);
            assert.strictEqual((await swiftPackage.dependencies).length, 0);
            assert.strictEqual((await swiftPackage.targets).length, 0);
        });
    });

    suite("package-traits", () => {
        const asset = "package-traits";
        let folderContext: FolderContext;
        let resetSettings: (() => Promise<void>) | undefined;

        activateExtensionForSuite({
            async setup(api) {
                const ctx = await api.waitForWorkspaceContext();
                folderContext = getFolderContext(ctx, asset);
                swiftPackage = folderContext.swiftPackage;
            },
            testAssets: [asset],
        });

        afterEach(async () => {
            await resetSettings?.();
            resetSettings = undefined;
        });

        test("Reloads when swift.packageArguments enables a trait", async function () {
            // Package traits were added in Swift 6.1
            if (folderContext.swiftVersion.isLessThan(new Version(6, 1, 0))) {
                this.skip();
            }
            assert.strictEqual(await swiftPackage.isValid, true);
            assert.deepStrictEqual(await swiftPackage.dependencies, []);

            const packageUpdated = new Promise<void>(resolve => {
                const disposable = folderContext.workspaceContext.onDidChangeFolders(event => {
                    if (
                        event.folder === folderContext &&
                        event.operation === FolderOperation.packageUpdated
                    ) {
                        disposable.dispose();
                        resolve();
                    }
                });
            });
            resetSettings = await updateSettings({
                "swift.packageArguments": ["--traits", "Package2"],
            });
            await packageUpdated;

            const dependencies = await swiftPackage.dependencies;
            assert.deepStrictEqual(
                dependencies.map(dependency => dependency.identity),
                ["package2"]
            );
        });
    });

    suite("identity-case", () => {
        const asset = "identity-case";

        activateExtensionForSuite({
            async setup(api) {
                const ctx = await api.waitForWorkspaceContext();
                swiftPackage = getFolderContext(ctx, asset).swiftPackage;
            },
            testAssets: [asset],
        });

        test("Identity case-insensitivity", async function () {
            const isValid = await swiftPackage.isValid;
            if (!isValid) {
                // Sometimes SPM fails to resolve swift-log with
                // Couldn’t get revision ‘1.6.2^{commit}’:
                // fatal: Needed a single revision
                // This is an issue with SPM itself so we skip in that case.
                this.skip();
            }
            assert.strictEqual((await swiftPackage.dependencies).length, 1);
            assert(swiftPackage.resolved !== undefined);
            assert.strictEqual(swiftPackage.resolved.pins.length, 1);
            assert.strictEqual(swiftPackage.resolved.pins[0].identity, "yams");
        });
    });

    suite("identity-different", () => {
        const asset = "identity-different";

        activateExtensionForSuite({
            async setup(api) {
                const ctx = await api.waitForWorkspaceContext();
                swiftPackage = getFolderContext(ctx, asset).swiftPackage;
            },
            testAssets: [asset],
        });

        test("Identity case-different", async function () {
            const isValid = await swiftPackage.isValid;
            if (!isValid) {
                // Sometimes SPM fails to resolve swift-log with
                // Couldn’t get revision ‘1.6.2^{commit}’:
                // fatal: Needed a single revision
                // This is an issue with SPM itself so we skip in that case.
                this.skip();
            }
            assert.strictEqual((await swiftPackage.dependencies).length, 1);
            assert(swiftPackage.resolved !== undefined);
            assert.strictEqual(swiftPackage.resolved.pins.length, 1);
            assert.strictEqual(swiftPackage.resolved.pins[0].identity, "swift-log");
        });
    });
});
