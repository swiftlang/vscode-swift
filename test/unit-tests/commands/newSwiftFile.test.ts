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
import { match, stub } from "sinon";
import * as vscode from "vscode";

import { newSwiftFile } from "@src/commands/newFile";
import { fileExists } from "@src/utilities/filesystem";
import { TemporaryFolder } from "@src/utilities/tempFolder";

import { mockGlobalObject } from "../../MockUtils";

suite("newSwiftFile Command Test Suite", () => {
    const workspaceMock = mockGlobalObject(vscode, "workspace");
    const windowMock = mockGlobalObject(vscode, "window");
    const languagesMock = mockGlobalObject(vscode, "languages");

    test("Creates a blank file if no URI is provided", async () => {
        await newSwiftFile();

        expect(workspaceMock.openTextDocument).to.have.been.calledWith({ language: "swift" });
        expect(windowMock.showTextDocument).to.have.been.calledOnce;
    });

    for (const [label, input] of [
        ["string", "not-a-uri"],
        ["number", 42],
        ["object", {}],
        ["empty string", ""],
        ["zero", 0],
        ["false", false],
        ["NaN", NaN],
    ] as const) {
        test(`Rejects an invalid ${label} argument before accessing a directory or an editor`, async () => {
            const isDirectory = stub().resolves(true);
            await expect(newSwiftFile(input, isDirectory)).to.be.rejectedWith(
                TypeError,
                "swift.newFile expects a VS Code Uri."
            );
            expect(isDirectory).not.to.have.been.called;
            expect(workspaceMock.openTextDocument).not.to.have.been.called;
            expect(windowMock.showSaveDialog).not.to.have.been.called;
            expect(windowMock.showTextDocument).not.to.have.been.called;
        });
    }

    test("Treats a null URI as an omitted argument", async () => {
        const isDirectory = stub();
        await newSwiftFile(null, isDirectory);
        expect(isDirectory).not.to.have.been.called;
        expect(windowMock.showSaveDialog).not.to.have.been.called;
        expect(workspaceMock.openTextDocument).to.have.been.calledOnceWithExactly({
            language: "swift",
        });
        expect(windowMock.showTextDocument).to.have.been.calledOnce;
    });

    test("Uses the parent directory of a valid file URI", async () => {
        const folder = await TemporaryFolder.create();
        const file = vscode.Uri.file(path.join(folder.path, "Source.swift"));
        windowMock.showSaveDialog.resolves(undefined);
        const isDirectory = stub().resolves(false);

        await newSwiftFile(file, isDirectory);

        expect(isDirectory).to.have.been.calledOnceWithExactly(file);
        expect(windowMock.showSaveDialog).to.have.been.calledOnce;
        expect(windowMock.showSaveDialog.firstCall.args[0]?.defaultUri?.fsPath).to.equal(
            path.join(path.dirname(file.fsPath), "Untitled.swift")
        );
        expect(workspaceMock.openTextDocument).not.to.have.been.called;
        expect(windowMock.showTextDocument).not.to.have.been.called;
    });

    test("Creates file at provided directory", async () => {
        const folder = await TemporaryFolder.create();
        const file = path.join(folder.path, "MyFile.swift");
        windowMock.showSaveDialog.resolves(vscode.Uri.file(file));

        await newSwiftFile(vscode.Uri.file(folder.path), () => Promise.resolve(true));

        await expect(fileExists(file)).to.eventually.be.true;

        expect(workspaceMock.openTextDocument).to.have.been.calledOnce;
        expect(languagesMock.setTextDocumentLanguage).to.have.been.calledOnceWith(
            match.any,
            "swift"
        );
        expect(windowMock.showTextDocument).to.have.been.calledOnce;
    });
});
