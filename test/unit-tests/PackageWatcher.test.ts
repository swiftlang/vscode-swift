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
import * as sinon from "sinon";
import * as vscode from "vscode";

import { FolderContext } from "@src/FolderContext";
import { PackageWatcher } from "@src/PackageWatcher";
import { SwiftPackage } from "@src/SwiftPackage";
import { FolderOperation } from "@src/WorkspaceContext";

import { instance, mockFn, mockGlobalEvent, mockObject } from "../MockUtils";

suite("PackageWatcher Suite", () => {
    const onDidChangeConfiguration = mockGlobalEvent(vscode.workspace, "onDidChangeConfiguration");

    let clock: sinon.SinonFakeTimers;
    let watcher: PackageWatcher;
    let folderContext: ReturnType<typeof createMockFolderContext>;

    function createMockFolderContext() {
        const swiftPackage = mockObject<SwiftPackage>({
            resolved: { fileHash: 123 } as any,
        });
        return mockObject<FolderContext>({
            folder: vscode.Uri.file("/package-watcher-test"),
            reload: mockFn(s => s.resolves()),
            fireEvent: mockFn(s => s.resolves()),
            reloadPackageResolved: mockFn(s => s.resolves()),
            swiftPackage: instance(swiftPackage),
        });
    }

    setup(() => {
        clock = sinon.useFakeTimers();
        folderContext = createMockFolderContext();
        watcher = new PackageWatcher(instance(folderContext));
    });

    teardown(() => {
        watcher.dispose();
        clock.restore();
    });

    suite("handlePackageSwiftChange", () => {
        test("executes after 500ms", async () => {
            void watcher.handlePackageSwiftChange();

            expect(folderContext.reload).to.not.have.been.called;

            await clock.tickAsync(500);

            expect(folderContext.reload).to.have.been.calledOnce;
            expect(folderContext.fireEvent).to.have.been.calledOnceWith(
                FolderOperation.packageUpdated
            );
        });

        test("resets timer on rapid calls", async () => {
            void watcher.handlePackageSwiftChange();
            await clock.tickAsync(200);
            void watcher.handlePackageSwiftChange();
            await clock.tickAsync(200);
            void watcher.handlePackageSwiftChange();

            expect(folderContext.reload).to.not.have.been.called;

            await clock.tickAsync(500);

            expect(folderContext.reload).to.have.been.calledOnce;
        });

        test("does not execute if disposed before timeout", async () => {
            void watcher.handlePackageSwiftChange();
            await clock.tickAsync(200);

            watcher.dispose();
            await clock.tickAsync(500);

            expect(folderContext.reload).to.not.have.been.called;
        });
    });

    suite("swift.packageArguments", () => {
        async function changeSetting(changed: string) {
            await onDidChangeConfiguration.fire({
                affectsConfiguration: section => section === changed,
            });
        }

        setup(async () => {
            await watcher.install();
        });

        test("reloads the package when the setting changes", async () => {
            void changeSetting("swift.packageArguments");
            await clock.tickAsync(500);

            expect(folderContext.reload).to.have.been.calledOnce;
            expect(folderContext.fireEvent).to.have.been.calledOnceWith(
                FolderOperation.packageUpdated
            );
            expect(folderContext.reload).to.have.been.calledBefore(folderContext.fireEvent);
        });

        test("reloads the package once for rapid changes", async () => {
            void changeSetting("swift.packageArguments");
            await clock.tickAsync(200);
            void changeSetting("swift.packageArguments");
            await clock.tickAsync(500);

            expect(folderContext.reload).to.have.been.calledOnce;
        });

        test("ignores changes to other settings", async () => {
            void changeSetting("swift.buildArguments");
            await clock.tickAsync(500);

            expect(folderContext.reload).to.not.have.been.called;
        });

        test("stops listening once disposed", async () => {
            watcher.dispose();

            void changeSetting("swift.packageArguments");
            await clock.tickAsync(500);

            expect(folderContext.reload).to.not.have.been.called;
        });
    });

    suite("handlePackageResolvedChange", () => {
        test("executes after 500ms", async () => {
            void watcher.handlePackageResolvedChange();

            expect(folderContext.reloadPackageResolved).to.not.have.been.called;

            await clock.tickAsync(500);

            expect(folderContext.reloadPackageResolved).to.have.been.calledOnce;
        });

        test("resets timer on rapid calls", async () => {
            void watcher.handlePackageResolvedChange();
            await clock.tickAsync(200);
            void watcher.handlePackageResolvedChange();
            await clock.tickAsync(200);
            void watcher.handlePackageResolvedChange();

            expect(folderContext.reloadPackageResolved).to.not.have.been.called;

            await clock.tickAsync(500);

            expect(folderContext.reloadPackageResolved).to.have.been.calledOnce;
        });

        test("does not execute if disposed before timeout", async () => {
            void watcher.handlePackageResolvedChange();
            await clock.tickAsync(200);

            watcher.dispose();
            await clock.tickAsync(500);

            expect(folderContext.reloadPackageResolved).to.not.have.been.called;
        });
    });
});
