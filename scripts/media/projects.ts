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
import { createHash } from "crypto";
import { rmSync, rmdirSync } from "fs";
import { access, appendFile, mkdir, readFile, rm, rmdir, writeFile } from "fs/promises";
import * as os from "os";
import * as path from "path";

import { runForOutput, runShowingOutput } from "./commands";

/** The projects that scenarios can open. */
export type ProjectName = "hello-world" | "SlothCreator" | "vapor";

/**
 * The release of Vapor used for the test recording. Vapor 4 still uses XCTest, as the original
 * recording did.
 */
const VAPOR_VERSION = "4.122.4";

/** The SlothCreator sources that use SwiftUI, which only Apple's platforms have. */
const SLOTH_CREATOR_SWIFTUI_SOURCES = [
    "Sources/SlothCreator/Viewing/HabitatView.swift",
    "Sources/SlothCreator/Viewing/Image+initWithSloth.swift",
    "Sources/SlothCreator/Viewing/PowerPicker.swift",
    "Sources/SlothCreator/Viewing/SlothView.swift",
];

/**
 * Apple's SlothCreator sample, from "SlothCreator: Building DocC documentation in Xcode". It's
 * downloaded rather than added to this repository, and checked against this checksum so that
 * every capture uses the same files. If Apple republishes it, update both.
 */
const SLOTH_CREATOR = {
    url: "https://docs-assets.developer.apple.com/published/f8c6b4c6c9eb/SlothCreatorBuildingDocCDocumentationInXcode.zip",
    sha256: "d772e754af8e096b8bd3e1b386d0465ac192a164944ab59ccf8fef3a2dbff418",
};

/** Where projects are made, so that their paths look like the ones people have. */
export const SOURCE_DIR = path.join(os.homedir(), "swift");

/**
 * The projects that a capture run makes in SOURCE_DIR. The run opens it at the start, and closes
 * it at the end, which removes every project the run made, and SOURCE_DIR too if the run created
 * it. It never removes anything the run didn't make.
 */
export class SourceFolders {
    private readonly folders = new Set<string>();
    private createdSourceDir = false;

    /** Creates SOURCE_DIR if it's missing. checkPrerequisites makes sure that it's empty. */
    async open(): Promise<void> {
        // mkdir returns undefined if the folder was already there.
        this.createdSourceDir = (await mkdir(SOURCE_DIR, { recursive: true })) !== undefined;
    }

    /**
     * Returns the path for a new project, failing if something is already there so that a run
     * never changes or removes a folder it didn't make. close removes the project, if remove
     * hasn't already.
     */
    async reserve(name: string): Promise<string> {
        const folder = path.join(SOURCE_DIR, name);
        if (await exists(folder)) {
            throw new Error(
                `${folder} already exists. Move it, or remove it if an earlier capture run left it behind.`
            );
        }
        this.folders.add(folder);
        return folder;
    }

    /** Removes a project that reserve returned. */
    async remove(folder: string): Promise<void> {
        await rm(folder, { force: true, recursive: true });
        this.folders.delete(folder);
    }

    /** Removes every project the run made, and SOURCE_DIR if the run created it. */
    async close(): Promise<void> {
        for (const folder of this.folders) {
            await this.remove(folder);
        }
        if (this.createdSourceDir) {
            // Fails if anything else is in the folder, rather than removing what isn't known.
            await rmdir(SOURCE_DIR);
        }
    }

    /**
     * Does what close does, but synchronously, so that it can run when the process is stopped,
     * such as with Ctrl+C. Leaves SOURCE_DIR if anything else is in it.
     */
    closeSync(): void {
        for (const folder of this.folders) {
            rmSync(folder, { force: true, recursive: true });
        }
        this.folders.clear();
        if (this.createdSourceDir) {
            try {
                rmdirSync(SOURCE_DIR);
            } catch {
                // Something else is in the folder, so leave it.
            }
        }
    }
}

/**
 * Prepares the projects that scenarios open, building each one before VS Code starts so that
 * recordings don't spend their time waiting for a first build. Each project is only prepared
 * if a selected scenario needs it.
 */
export class Projects {
    private readonly prepared = new Map<ProjectName, Promise<string>>();

    /**
     * @param cacheDir A folder that persists between runs, for projects that are slow to prepare.
     * @param sourceFolders Where projects that aren't cached are made.
     * @param print Reports progress.
     */
    constructor(
        private readonly cacheDir: string,
        private readonly sourceFolders: SourceFolders,
        private readonly print: (message: string) => Promise<void>
    ) {}

    /** Returns the folder of the given project, preparing it the first time it's needed. */
    folder(name: ProjectName): Promise<string> {
        let folder = this.prepared.get(name);
        if (folder === undefined) {
            folder = this.prepare(name);
            this.prepared.set(name, folder);
        }
        return folder;
    }

    private async prepare(name: ProjectName): Promise<string> {
        switch (name) {
            case "hello-world":
                return await this.prepareHelloWorld();
            case "SlothCreator":
                return await this.prepareSlothCreator();
            case "vapor":
                return await this.prepareVapor();
        }
    }

    /** Creates the package that Create New Project makes from the Executable template. */
    private async prepareHelloWorld(): Promise<string> {
        const folder = await this.sourceFolders.reserve("hello-world");
        await mkdir(folder);
        await runShowingOutput(
            "swift",
            ["package", "init", "--type", "executable", "--name", "hello-world"],
            {
                cwd: folder,
            }
        );
        await runShowingOutput("swift", ["build", "--package-path", folder]);
        return folder;
    }

    /**
     * Unpacks the SlothCreator sample, downloading it into the cache the first time, and builds
     * it. The sample includes its git history, as it did in the original recording.
     */
    private async prepareSlothCreator(): Promise<string> {
        const archive = path.join(this.cacheDir, path.basename(SLOTH_CREATOR.url));
        if (!(await exists(archive))) {
            await this.print(`Downloading ${SLOTH_CREATOR.url}...`);
            const response = await fetch(SLOTH_CREATOR.url);
            if (!response.ok) {
                throw new Error(
                    `Couldn't download ${SLOTH_CREATOR.url}: ${response.status} ${response.statusText}`
                );
            }
            const data = Buffer.from(await response.arrayBuffer());
            checkSlothCreator(data, SLOTH_CREATOR.url);
            await mkdir(this.cacheDir, { recursive: true });
            await writeFile(archive, data);
        } else {
            checkSlothCreator(await readFile(archive), archive);
        }
        const folder = await this.sourceFolders.reserve("SlothCreator");
        await mkdir(folder);
        await runShowingOutput("unzip", ["-q", archive, "-d", folder]);
        // The sample's .gitignore is for Xcode, so source control would count every file that
        // SwiftPM builds as a change. Excluding them here leaves the sample's own files as they are.
        await appendFile(path.join(folder, ".git", "info", "exclude"), "/.build/\n");
        if (process.platform !== "darwin") {
            await skipSwiftUISources(folder);
        }
        await runShowingOutput("swift", ["build", "--package-path", folder]);
        return folder;
    }

    /**
     * Clones Vapor into the cache, or resets an earlier clone, and builds it with code coverage
     * when it hasn't been built with this toolchain. Building and testing Vapor takes several
     * minutes, so the build is kept.
     */
    private async prepareVapor(): Promise<string> {
        const folder = path.join(this.cacheDir, "vapor");
        // Records what the kept build was made from. A different toolchain can't reuse it, so
        // without this, the recording would show the extension rebuilding all of Vapor.
        const marker = path.join(folder, ".build", "capture-warmed");
        if (!(await exists(path.join(folder, ".git")))) {
            await mkdir(this.cacheDir, { recursive: true });
            await runShowingOutput("git", [
                "clone",
                "--depth",
                "1",
                "--branch",
                VAPOR_VERSION,
                "https://github.com/vapor/vapor.git",
                folder,
            ]);
        } else {
            try {
                // Remove anything a previous capture added, such as .vscode, but keep the build.
                await runShowingOutput("git", ["-C", folder, "reset", "--hard", "--quiet"]);
                await runShowingOutput("git", [
                    "-C",
                    folder,
                    "clean",
                    "-fdx",
                    "--quiet",
                    "-e",
                    ".build",
                ]);
                // The clone is kept between runs, so it's from an earlier VAPOR_VERSION if that
                // has changed since. The build is kept too, and rebuilt because of the marker.
                if (!(await isCheckoutOfTag(folder, VAPOR_VERSION))) {
                    await this.print(`Updating the Vapor clone to ${VAPOR_VERSION}...`);
                    await runShowingOutput("git", [
                        "-C",
                        folder,
                        "fetch",
                        "--quiet",
                        "--depth",
                        "1",
                        "origin",
                        "tag",
                        VAPOR_VERSION,
                    ]);
                    await runShowingOutput("git", [
                        "-C",
                        folder,
                        "checkout",
                        "--quiet",
                        "--detach",
                        VAPOR_VERSION,
                    ]);
                }
            } catch (error) {
                throw new Error(
                    `Couldn't prepare the Vapor clone in ${folder}: ${error}. Remove the ` +
                        "folder, and the next run will clone and build Vapor again, which " +
                        "takes several minutes.",
                    { cause: error }
                );
            }
        }
        const toolchain = (await runForOutput("swift", ["--version"], { cwd: folder }))
            .split("\n")[0]
            .trim();
        const warmedWith = `Vapor ${VAPOR_VERSION}, ${toolchain}`;
        if ((await readFile(marker, "utf8").catch(() => "")) !== warmedWith) {
            await this.print(`Building and testing Vapor ${VAPOR_VERSION} with code coverage...`);
            // Run the tests once with coverage, which is how the extension builds them for a
            // coverage run, so the recorded run can reuse this build. If a test fails here, it
            // would fail in the recording too, so stop.
            await runShowingOutput("swift", [
                "test",
                "--enable-code-coverage",
                "--package-path",
                folder,
            ]);
            await writeFile(marker, warmedWith);
        }
        return folder;
    }
}

/**
 * Leaves SlothCreator's SwiftUI views out of the build, so that it builds where there's no
 * SwiftUI, and the documentation preview can resolve links to its other symbols. The recording
 * doesn't show these files, and git is told to ignore the change, so source control stays clean.
 */
async function skipSwiftUISources(folder: string) {
    for (const source of SLOTH_CREATOR_SWIFTUI_SOURCES) {
        const file = path.join(folder, source);
        const contents = await readFile(file, "utf8");
        await writeFile(file, `#if canImport(SwiftUI)\n${contents}\n#endif\n`);
    }
    await runShowingOutput("git", [
        "-C",
        folder,
        "update-index",
        "--skip-worktree",
        ...SLOTH_CREATOR_SWIFTUI_SOURCES,
    ]);
}

/** Fails unless the data is the SlothCreator sample that the captures were made with. */
function checkSlothCreator(data: Buffer, source: string) {
    const sha256 = createHash("sha256").update(data).digest("hex");
    if (sha256 !== SLOTH_CREATOR.sha256) {
        throw new Error(
            `${source} has the SHA-256 checksum ${sha256}, not ${SLOTH_CREATOR.sha256}. ` +
                "If Apple has republished the sample, update SLOTH_CREATOR in projects.ts."
        );
    }
}

/** Returns whether the git repository in the folder has the given tag checked out. */
async function isCheckoutOfTag(folder: string, tag: string): Promise<boolean> {
    try {
        const [head, tagged] = await Promise.all([
            runForOutput("git", ["-C", folder, "rev-parse", "HEAD"]),
            runForOutput("git", ["-C", folder, "rev-parse", `refs/tags/${tag}^{commit}`]),
        ]);
        return head.trim() === tagged.trim();
    } catch {
        return false;
    }
}

async function exists(file: string): Promise<boolean> {
    return await access(file).then(
        () => true,
        () => false
    );
}
