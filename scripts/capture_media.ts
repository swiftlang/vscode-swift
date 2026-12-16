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
/* eslint-disable no-console */
// Captures the GIFs used in the README and the welcome walkthrough by driving a real copy of
// VS Code with the extension installed.
//
// Usage: npm run capture-media -- [--only <name>[,<name>...]]
//
// See scripts/media/README.md for what it needs, the folders it uses, and troubleshooting.
import { spawn } from "child_process";
import { rmSync } from "fs";
import { appendFile, cp, mkdir, readFile, rm, stat, writeFile } from "fs/promises";
import * as os from "os";
import * as path from "path";

import {
    getExtensionVersion,
    getRootDirectory,
    main,
    packageExtension,
    withTemporaryDirectory,
} from "./lib/utilities";
import { findExecutable, runForOutput } from "./media/commands";
import { CaptureError, wrapForTerminal } from "./media/errors";
import { checkDebugger, checkPrerequisites } from "./media/preflight";
import { Projects, SOURCE_DIR, SourceFolders } from "./media/projects";
import { scenarios } from "./media/scenarios";
import { Scenario } from "./media/scenarios/scenario";
import {
    CaptureWindow,
    installExtensions,
    isExtensionInstalled,
    launchVSCode,
    resolveVSCodeExecutable,
} from "./media/vscode";
import { Workbench } from "./media/workbench";

const LLDB_DAP_EXTENSION = "llvm-vs-code-extensions.lldb-dap";

/**
 * Where to create the temporary directory for a capture run. VS Code creates a socket in its
 * user data directory, and socket paths are limited to about 100 characters. The system's
 * temporary directory on macOS is too deep for that, so use /tmp instead.
 */
const TEMPORARY_DIRECTORY_PREFIX = "/tmp/vscode-swift-media-";

interface Options {
    only?: string[];
}

function parseOptions(args: string[]): Options {
    const options: Options = {};
    for (let index = 0; index < args.length; index++) {
        const arg = args[index];
        if (arg === "--only") {
            if (index + 1 >= args.length || args[index + 1].startsWith("--")) {
                throw new CaptureError("--only needs a comma-separated list of scenarios.");
            }
            options.only = args[++index].split(",");
        } else {
            throw new CaptureError(`Unknown argument '${arg}'. The only option is --only.`);
        }
    }
    return options;
}

function selectScenarios(only: string[] | undefined): Scenario[] {
    if (only === undefined) {
        return scenarios;
    }
    const names = scenarios.map(scenario => scenario.name);
    const unknown = only.filter(name => !names.includes(name));
    if (unknown.length > 0) {
        throw new CaptureError(
            `Unknown scenario '${unknown[0]}'. Choose from: ${names.join(", ")}.`
        );
    }
    return scenarios.filter(scenario => only.includes(scenario.name));
}

/** Builds a VSIX of the extension in this repository and returns its path. */
async function buildExtension(): Promise<string> {
    const manifest = JSON.parse(
        await readFile(path.join(getRootDirectory(), "package.json"), "utf8")
    );
    const version = await getExtensionVersion();
    const devVersion = `${version.major}.${version.minor}.${version.patch}-dev`;
    await packageExtension(devVersion);
    return path.join(getRootDirectory(), `${manifest.name}-${devVersion}.vsix`);
}

/**
 * Installs the extensions that captures use into a folder kept between runs, and returns the
 * folder. Only the first run downloads LLDB DAP from the Marketplace. The Swift extension is
 * built and installed every time, so that captures show the code in this repository.
 */
async function installCaptureExtensions(
    executable: string,
    tempDir: string,
    print: (message: string) => Promise<void>
): Promise<string> {
    const vsix = process.env["VSCODE_SWIFT_VSIX"] ?? (await buildExtension());
    await print(`Extension: ${vsix}`);
    const extensionsDir = path.join(getRootDirectory(), ".vscode-test", "capture-extensions");
    const downloads = (await isExtensionInstalled(extensionsDir, LLDB_DAP_EXTENSION))
        ? []
        : [LLDB_DAP_EXTENSION];
    await installExtensions(executable, extensionsDir, path.join(tempDir, "cli"), [
        ...downloads,
        vsix,
    ]);
    return extensionsDir;
}

/**
 * Returns where the swift command is found and its version, in the folder that projects are
 * built in, which can be different from this repository's with toolchain managers like swiftly.
 */
async function describeSwift(): Promise<string> {
    const location = await findExecutable("swift");
    const version = await runForOutput("swift", ["--version"], {
        cwd: path.dirname(SOURCE_DIR),
    });
    return `${location} (${version.split("\n")[0].trim()})`;
}

/** What every scenario in a capture run shares. */
interface CaptureEnvironment {
    executable: string;
    extensionsDir: string;
    projects: Projects;
    sourceFolders: SourceFolders;
    tempDir: string;
    /** The folder for the run's log, VS Code's logs, and screenshots of failures. */
    logsDir: string;
    /** Reports progress, in the terminal and the log file. */
    print: (message: string) => Promise<void>;
    /** Records details, such as VS Code's output, in the log file only. */
    log: (message: string) => Promise<void>;
    /** The debugger check for each project folder, so that it only runs once per project. */
    debuggerChecks: Map<string, Promise<void>>;
}

/** What a scenario saved. */
interface Capture {
    /** The file, relative to the repository root. */
    file: string;
    bytes: number;
    milliseconds: number;
}

/** Captures one scenario in its own VS Code window, returning what it saved if it succeeded. */
async function captureScenario(
    scenario: Scenario,
    environment: CaptureEnvironment
): Promise<Capture | undefined> {
    const { executable, extensionsDir, projects, sourceFolders, tempDir, logsDir } = environment;
    const { print, log } = environment;
    const output = path.join(getRootDirectory(), scenario.asset);
    await mkdir(path.dirname(output), { recursive: true });
    const userDataDir = path.join(tempDir, `user-data-${scenario.name}`);
    const screenshot = path.join(logsDir, `failure-${scenario.name}.png`);
    const html = path.join(logsDir, `failure-${scenario.name}.html`);
    await rm(screenshot, { force: true });
    await rm(html, { force: true });
    // Projects that the scenario makes itself, which are removed once VS Code has closed.
    const scenarioFolders: string[] = [];
    await print(`Capturing ${scenario.name}...`);
    const started = Date.now();
    let window: CaptureWindow | undefined;
    try {
        const workspace =
            scenario.project !== undefined ? await projects.folder(scenario.project) : undefined;
        await log(`  Workspace: ${workspace ?? "none"}`);
        if (workspace !== undefined && scenario.debuggedProduct !== undefined) {
            await checkDebuggerOnce(workspace, scenario.debuggedProduct, environment);
        }
        window = await launchVSCode({
            executable,
            extensionsDir,
            userDataDir,
            workspace: scenario.startsEmpty ? undefined : workspace,
            settings: scenario.settings,
            deviceScaleFactor: scenario.deviceScaleFactor,
            disabledExtensions: scenario.disabledExtensions,
            log: message => void log(message),
        });
        const { page } = window;
        page.on("console", message => {
            if (message.type() === "error") {
                void log(`  [console] ${message.text()}`);
            }
        });
        const workbench = new Workbench(page);
        if (scenario.sidebarWidth !== undefined) {
            await workbench.setSidebarWidth(scenario.sidebarWidth);
        }
        await scenario.run({
            page,
            workbench,
            output,
            workspace,
            reserveSourceFolder: async name => {
                const folder = await sourceFolders.reserve(name);
                scenarioFolders.push(folder);
                return folder;
            },
        });
        // Fail, rather than keep a capture of the wrong size, if the window changed size.
        await window.checkSize();
        const capture: Capture = {
            file: path.relative(getRootDirectory(), output),
            bytes: (await stat(output)).size,
            milliseconds: Date.now() - started,
        };
        await print(
            `  Saved ${capture.file} (${formatSize(capture.bytes)}) in ` +
                `${formatDuration(capture.milliseconds)}.`
        );
        return capture;
    } catch (error) {
        if (error instanceof CaptureError) {
            // The computer can't capture anything, so stop rather than try every scenario.
            await print(`  Failed: ${error.message}`);
            throw error;
        }
        await print(`  Failed: ${error instanceof Error ? error.stack : error}`);
        if (window !== undefined) {
            await saveFailureDetails(window, screenshot, html, print);
        }
        return undefined;
    } finally {
        await window?.app.close().catch(() => {});
        for (const folder of scenarioFolders) {
            await sourceFolders.remove(folder);
        }
        // Keep VS Code's logs, which include the Swift extension's output, for diagnosing failures.
        const vscodeLogsDir = path.join(logsDir, `logs-${scenario.name}`);
        await rm(vscodeLogsDir, { force: true, recursive: true });
        await cp(path.join(userDataDir, "logs"), vscodeLogsDir, { recursive: true }).catch(
            () => {}
        );
        await log(`  Saved VS Code's logs to ${vscodeLogsDir}.`);
    }
}

/**
 * Saves a screenshot of the window and its HTML, which shows what selectors can match when VS
 * Code's markup has changed.
 */
async function saveFailureDetails(
    window: CaptureWindow,
    screenshot: string,
    html: string,
    print: (message: string) => Promise<void>
): Promise<void> {
    try {
        await window.page.screenshot({ path: screenshot });
        await print(`  Saved a screenshot of the window to ${screenshot}.`);
        await writeFile(html, await window.page.content());
        await print(`  Saved the window's HTML to ${html}.`);
    } catch {
        // The window has closed, so there's nothing to save.
    }
}

/** Checks that LLDB can run a project's program, only checking each project once per run. */
async function checkDebuggerOnce(
    workspace: string,
    product: string,
    { debuggerChecks, print }: CaptureEnvironment
): Promise<void> {
    let check = debuggerChecks.get(workspace);
    if (check === undefined) {
        await print(`  Checking that LLDB can run ${product}...`);
        check = checkDebugger(workspace, product);
        debuggerChecks.set(workspace, check);
    }
    await check;
}

/**
 * Stops the computer sleeping, or turning off its display, until this process exits. A capture
 * run takes several minutes, and sleep closes VS Code's window partway through a recording.
 */
function preventSleep() {
    const [command, ...args] =
        process.platform === "darwin"
            ? ["/usr/bin/caffeinate", "-d", "-i", "-w", String(process.pid)]
            : [
                  "/usr/bin/systemd-inhibit",
                  "--what=idle:sleep",
                  "--who=capture-media",
                  "--why=Capturing recordings of VS Code",
                  "/usr/bin/tail",
                  `--pid=${process.pid}`,
                  "-f",
                  "/dev/null",
              ];
    spawn(command, args, { stdio: "ignore" })
        .on("error", error =>
            console.warn(`Couldn't stop the computer sleeping during the capture: ${error}`)
        )
        .unref();
}

/**
 * Runs cleanUp if the process is stopped, such as with Ctrl+C, which skips finally blocks, and
 * then exits. Returns a function that stops watching for that.
 */
function onInterrupt(cleanUp: () => void): () => void {
    const interrupted = (signal: NodeJS.Signals) => {
        console.error(`\nStopped by ${signal}. Cleaning up.`);
        cleanUp();
        // Exit the way a shell reports a process stopped by the signal.
        process.exit(128 + os.constants.signals[signal]);
    };
    process.once("SIGINT", interrupted);
    process.once("SIGTERM", interrupted);
    return () => {
        process.off("SIGINT", interrupted);
        process.off("SIGTERM", interrupted);
    };
}

async function capture() {
    const options = parseOptions(process.argv.slice(2));
    const selected = selectScenarios(options.only);
    preventSleep();
    // Keep logs with the run's other files in .vscode-test, which git ignores.
    const logsDir = path.join(getRootDirectory(), ".vscode-test", "capture-logs");
    await mkdir(logsDir, { recursive: true });
    const logFile = path.join(logsDir, "capture.log");
    await rm(logFile, { force: true });
    const log = async (message: string) => {
        await appendFile(logFile, `[${new Date().toISOString()}] ${message}\n`);
    };
    const print = async (message: string) => {
        console.log(message);
        await log(message);
    };
    const started = Date.now();

    for (const warning of await checkPrerequisites(selected)) {
        await print(`Warning: ${warning}`);
    }

    const captures: Capture[] = [];
    const failures: string[] = [];
    await withTemporaryDirectory(TEMPORARY_DIRECTORY_PREFIX, async tempDir => {
        const executable = await resolveVSCodeExecutable();
        await print(`VS Code: ${executable}`);
        const extensionsDir = await installCaptureExtensions(executable, tempDir, print);
        await print(`Swift: ${await describeSwift()}`);

        const sourceFolders = new SourceFolders();
        await sourceFolders.open();
        const stopWatching = onInterrupt(() => {
            sourceFolders.closeSync();
            rmSync(tempDir, { force: true, recursive: true });
        });
        const environment: CaptureEnvironment = {
            executable,
            extensionsDir,
            projects: new Projects(
                path.join(getRootDirectory(), ".vscode-test", "capture-projects"),
                sourceFolders,
                print
            ),
            sourceFolders,
            tempDir,
            logsDir,
            print,
            log,
            debuggerChecks: new Map(),
        };
        try {
            for (const scenario of selected) {
                const capture = await captureScenario(scenario, environment);
                if (capture !== undefined) {
                    captures.push(capture);
                } else {
                    failures.push(scenario.name);
                }
            }
        } finally {
            stopWatching();
            await sourceFolders.close();
        }
    });

    if (captures.length > 0) {
        console.log(summarize(captures, Date.now() - started));
    }
    if (failures.length > 0) {
        throw new CaptureError(`Failed to capture: ${failures.join(", ")}. See ${logFile}.`);
    }
    console.log("\nReview the changes with git status.");
}

/** Returns a table of what the run saved, with how big each file is and how long it took. */
function summarize(captures: Capture[], milliseconds: number): string {
    const count = captures.length === 1 ? "1 file" : `${captures.length} files`;
    const width = Math.max(...captures.map(capture => capture.file.length));
    const rows = captures.map(capture => {
        const size = formatSize(capture.bytes).padStart(7);
        const duration = formatDuration(capture.milliseconds).padStart(7);
        return `  ${capture.file.padEnd(width)}  ${size}  ${duration}`;
    });
    return [`\nCaptured ${count} in ${formatDuration(milliseconds)}:`, ...rows].join("\n");
}

function formatSize(bytes: number): string {
    return bytes < 1024 * 1024
        ? `${Math.round(bytes / 1024)} KB`
        : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDuration(milliseconds: number): string {
    const seconds = Math.round(milliseconds / 1000);
    return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

main(async () => {
    try {
        await capture();
    } catch (error) {
        if (error instanceof CaptureError) {
            // The message explains the problem, so a stack trace would only get in the way.
            console.error(wrapForTerminal(error.message));
            process.exit(1);
        }
        throw error;
    }
});
