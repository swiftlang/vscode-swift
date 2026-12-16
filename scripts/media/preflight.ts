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
// Checks that a capture run has what it needs before it starts, so that a missing tool or a
// folder left behind by an earlier run fails in seconds with an explanation, rather than partway
// through a recording.
import { readFile, readdir } from "fs/promises";
import * as path from "path";

import { findExecutable, runForAllOutput, runForOutput } from "./commands";
import { CaptureError } from "./errors";
import { SOURCE_DIR } from "./projects";
import { Scenario } from "./scenarios/scenario";

/** How long the debugger can take to run a program before the check gives up. */
const DEBUGGER_CHECK_TIMEOUT = 60_000;

/**
 * Checks everything the selected scenarios need that can be checked before the run starts, and
 * fails with every problem found, so that they can all be fixed at once. Returns warnings about
 * things that might cause problems but don't always.
 */
export async function checkPrerequisites(scenarios: Scenario[]): Promise<string[]> {
    const problems = [
        ...(await findMissingTools(scenarios)),
        ...(await findSwiftProblems()),
        ...findEnvironmentProblems(),
        ...(await findSourceDirProblems()),
        ...(await findToolchainProblems(scenarios)),
    ];
    if (problems.length > 0) {
        throw new CaptureError(
            "Can't start the capture:\n" + problems.map(problem => `- ${problem}`).join("\n")
        );
    }
    return await findWarnings(scenarios);
}

/** Returns a problem for each command that the selected scenarios need but isn't on PATH. */
async function findMissingTools(scenarios: Scenario[]): Promise<string[]> {
    const projects = new Set(scenarios.map(scenario => scenario.project));
    const tools: [string, string][] = [
        ["swift", "Install a Swift toolchain from https://www.swift.org/install."],
    ];
    if (projects.has("vapor") || projects.has("SlothCreator")) {
        tools.push(["git", "Install git, which clones Vapor and prepares SlothCreator."]);
    }
    if (projects.has("SlothCreator")) {
        tools.push(["unzip", "Install unzip, which unpacks the SlothCreator sample."]);
    }
    if (usesDebugger(scenarios)) {
        tools.push(["lldb", "Install LLDB, which comes with the Swift toolchain on Linux."]);
    }
    const problems: string[] = [];
    for (const [tool, fix] of tools) {
        if ((await findExecutable(tool)) === undefined) {
            problems.push(`${tool} isn't on PATH. ${fix}`);
        }
    }
    return problems;
}

/** Returns problems with the process's environment, such as having no display to draw on. */
function findEnvironmentProblems(): string[] {
    const problems: string[] = [];
    if (process.platform !== "darwin" && process.platform !== "linux") {
        problems.push(`Captures only work on macOS and Linux, not ${process.platform}.`);
    }
    if (
        process.platform === "linux" &&
        !process.env["DISPLAY"] &&
        !process.env["WAYLAND_DISPLAY"]
    ) {
        problems.push(
            "There's no display, because neither DISPLAY nor WAYLAND_DISPLAY is set. Run the " +
                "capture from a terminal in a desktop session, not over SSH."
        );
    }
    return problems;
}

/**
 * Returns a problem if swift doesn't run in the folder that projects are built in. Toolchain
 * managers such as swiftly choose a toolchain for each folder, from a .swift-version file in it
 * or a folder above it, so swift can work in this repository but not where projects are built.
 */
async function findSwiftProblems(): Promise<string[]> {
    if ((await findExecutable("swift")) === undefined) {
        // findMissingTools reports this.
        return [];
    }
    const folder = path.dirname(SOURCE_DIR);
    const output = await runForAllOutput("swift", ["--version"], { cwd: folder });
    if (/Swift version/.test(output)) {
        return [];
    }
    return [
        `swift doesn't run in ${folder}, where captures build their projects. It printed: ` +
            output.trim().replace(/\s+/g, " ") +
            (output.includes("swiftly")
                ? " To choose one everywhere, use swiftly use --global-default."
                : ""),
    ];
}

/**
 * Returns a problem if, on macOS, swift comes from the Command Line Tools and a selected scenario
 * needs more. They don't include XCTest, which Vapor's tests use, and SlothCreator doesn't build
 * with them either. A swift.org toolchain, such as one from swiftly, has what's needed even when
 * the Command Line Tools are selected, so only the system's swift is checked.
 */
async function findToolchainProblems(scenarios: Scenario[]): Promise<string[]> {
    const projects = new Set(scenarios.map(scenario => scenario.project));
    if (
        process.platform !== "darwin" ||
        !(projects.has("vapor") || projects.has("SlothCreator")) ||
        (await findExecutable("swift")) !== "/usr/bin/swift"
    ) {
        return [];
    }
    const developerDir = await runForOutput("xcode-select", ["--print-path"]).catch(() => "");
    if (!developerDir.trim().startsWith("/Library/Developer/CommandLineTools")) {
        return [];
    }
    return [
        "swift comes from the Command Line Tools, which can't build SlothCreator, or Vapor's " +
            "tests (which use XCTest), on macOS. Select Xcode with sudo xcode-select --switch " +
            "/Applications/Xcode.app, or put a swift.org toolchain first on PATH, such as " +
            "with swiftly.",
    ];
}

/** Returns a problem if SOURCE_DIR has anything in it, such as an interrupted run's projects. */
async function findSourceDirProblems(): Promise<string[]> {
    const leftovers = await readdir(SOURCE_DIR).catch(() => [] as string[]);
    if (leftovers.length === 0) {
        return [];
    }
    const shown = leftovers.slice(0, 5).join(", ") + (leftovers.length > 5 ? ", ..." : "");
    return [
        `${SOURCE_DIR} isn't empty (${shown}). Captures make their projects there, and the ` +
            "folder picker in createNewProject shows it, so it must be empty or missing. " +
            "Move anything you want to keep, and remove anything an interrupted capture " +
            "run left behind.",
    ];
}

/** Returns warnings about things that can spoil a capture, but don't always. */
async function findWarnings(scenarios: Scenario[]): Promise<string[]> {
    const warnings: string[] = [];
    if (usesDebugger(scenarios) && (await hasSmeWithoutSve())) {
        warnings.push(
            "This CPU has SME but not SVE, which is how Apple's M4 and later chips appear in a " +
                "Linux VM. Some versions of LLDB and GDB can't launch programs on it. If the " +
                "debugger check fails, add arm64.nosme to the kernel command line."
        );
    }
    return warnings;
}

function usesDebugger(scenarios: Scenario[]): boolean {
    return scenarios.some(scenario => scenario.debuggedProduct !== undefined);
}

/**
 * Checks that LLDB can launch the given program and run it to the end, which recordings that use
 * the debugger rely on. When it can't, VS Code only shows a dialog partway through the recording.
 */
export async function checkDebugger(packageFolder: string, product: string): Promise<void> {
    const binPath = await runForOutput("swift", [
        "build",
        "--show-bin-path",
        "--package-path",
        packageFolder,
    ]);
    const program = path.join(binPath.trim(), product);
    const output = await runForAllOutput("lldb", ["--batch", "-o", "run", program], {
        timeout: DEBUGGER_CHECK_TIMEOUT,
    });
    if (/exited with status = 0\b/.test(output)) {
        return;
    }
    const hint = (await hasSmeWithoutSve())
        ? " This CPU has SME but not SVE, which LLDB can't handle in some versions. Add " +
          "arm64.nosme to the kernel command line, or try a newer toolchain."
        : "";
    throw new Error(
        `LLDB couldn't run ${program}, so recordings that use the debugger would fail.${hint}\n` +
            `To reproduce it, run: lldb --batch -o run ${program}\n` +
            output.trim().split("\n").slice(-10).join("\n")
    );
}

/** Returns whether the CPU has SME but not SVE, which some debuggers can't handle on Linux. */
async function hasSmeWithoutSve(): Promise<boolean> {
    if (process.platform !== "linux" || process.arch !== "arm64") {
        return false;
    }
    const cpuinfo = await readFile("/proc/cpuinfo", "utf8").catch(() => "");
    const features = new Set(/^Features\s*:(.*)$/m.exec(cpuinfo)?.[1].trim().split(/\s+/));
    return features.has("sme") && !features.has("sve");
}
