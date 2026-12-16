//===----------------------------------------------------------------------===//
//
// This source file is part of the VS Code Swift open source project
//
// Copyright (c) 2023 the VS Code Swift project authors
// Licensed under Apache License v2.0
//
// See LICENSE.txt for license information
// See CONTRIBUTORS.txt for the list of VS Code Swift project authors
//
// SPDX-License-Identifier: Apache-2.0
//
//===----------------------------------------------------------------------===//
import * as vscode from "vscode";

import { InternalSwiftExtensionApi } from "../InternalSwiftExtensionApi";
import { SwiftLogger } from "../logging/SwiftLogger";
import { Disposable } from "../utilities/Disposable";
import { Version } from "../utilities/version";
import { LaunchConfigType } from "./debugAdapter";

/**
 * Factory class for building LoggingDebugAdapterTracker
 */
class LoggingDebugAdapterTrackerFactory implements vscode.DebugAdapterTrackerFactory {
    constructor(private api: InternalSwiftExtensionApi) {}

    createDebugAdapterTracker(
        session: vscode.DebugSession
    ): vscode.ProviderResult<vscode.DebugAdapterTracker> {
        const trackerOptions: LoggingDebugAdapterTrackerOptions = { ignoreConsoleOutput: true };
        if (session.type === LaunchConfigType.LLDB_DAP && process.platform === "win32") {
            // Normally, we ignore the console output category since it's reserved for messages from the
            // debugger. However, in Swift 6.3 lldb-dap cannot properly distinguish between lldb's and the
            // debuggee's output and will instead output everything under "console". Therefore, we need to
            // include the "console" category with this configuration.
            //
            // This issue was fixed in Swift 6.4, but the change cannot be easily cherry picked back to 6.3.
            const swiftVersion = this.api.workspaceContext?.folders.find(
                f => f.workspaceFolder.uri.fsPath === session.workspaceFolder?.uri.fsPath
            )?.swiftVersion;
            if (
                swiftVersion &&
                swiftVersion.isGreaterThanOrEqual(new Version(6, 3, 0)) &&
                swiftVersion.isLessThan(new Version(6, 4, 0))
            ) {
                trackerOptions.ignoreConsoleOutput = false;
            }
        }
        return new LoggingDebugAdapterTracker(session.id, trackerOptions, this.api.logger);
    }
}

interface OutputEventBody {
    category: string;
    output: string;
    exitCode: number | undefined;
}

interface DebugMessage {
    seq: number;
    type: string;
    event: string;
    body: OutputEventBody;
}

/**
 * Register the LoggingDebugAdapterTrackerFactory with the VS Code debug adapter tracker
 * @returns A disposable to be disposed when the extension is deactivated
 */
export function registerLoggingDebugAdapterTracker(api: InternalSwiftExtensionApi): Disposable {
    // Register the factory for both lldb-dap and CodeLLDB since either could be used when
    // resolving a Swift launch configuration.
    const trackerFactory = new LoggingDebugAdapterTrackerFactory(api);
    const subscriptions: Disposable[] = [
        vscode.debug.registerDebugAdapterTrackerFactory(LaunchConfigType.CODE_LLDB, trackerFactory),
        vscode.debug.registerDebugAdapterTrackerFactory(LaunchConfigType.LLDB_DAP, trackerFactory),
    ];

    // Return a disposable that cleans everything up.
    return Disposable.from(...subscriptions);
}

interface LoggingDebugAdapterTrackerOptions {
    ignoreConsoleOutput: boolean;
}

// Logged so we can tell whether a stuck debug session's process stopped or exited.
const lifecycleEvents = new Set(["process", "stopped", "exited", "terminated"]);

/**
 * Debug Adapter tracker that tracks debugger output to stdout and stderr and returns it
 */
export class LoggingDebugAdapterTracker implements vscode.DebugAdapterTracker {
    // keep a track of the logging debug trackers, so we can set the callback later on
    private static debugSessionIdMap: { [id: string]: LoggingDebugAdapterTracker } = {};

    private cb?: (output: string) => void;
    private exitHandler?: (exitCode: number) => void;
    private output: string[] = [];
    private exitCode: number | undefined;
    private ignoreConsoleOutput: boolean;

    constructor(
        public id: string,
        options: LoggingDebugAdapterTrackerOptions = { ignoreConsoleOutput: true },
        private logger?: SwiftLogger
    ) {
        LoggingDebugAdapterTracker.debugSessionIdMap[id] = this;
        this.ignoreConsoleOutput = options.ignoreConsoleOutput;
    }

    static setDebugSessionCallback(
        session: vscode.DebugSession,
        logger: SwiftLogger,
        cb: (log: string) => void,
        exitHandler: (exitCode: number) => void
    ) {
        const loggingDebugAdapter = this.debugSessionIdMap[session.id];
        if (loggingDebugAdapter) {
            loggingDebugAdapter.setCallbacks(cb, exitHandler);
            for (const o of loggingDebugAdapter.output) {
                cb(o);
            }
            if (loggingDebugAdapter.exitCode !== undefined) {
                exitHandler(loggingDebugAdapter.exitCode);
            }
            loggingDebugAdapter.output = [];
            loggingDebugAdapter.exitCode = undefined;
        } else {
            logger.error("Could not find debug adapter for session: " + session.id);
        }
    }

    setCallbacks(handleOutput: (output: string) => void, handleExit: (exitCode: number) => void) {
        this.cb = handleOutput;
        this.exitHandler = handleExit;
    }

    /**
     * The debug adapter has sent a Debug Adapter Protocol message to the editor. Check
     * it is a output message and is not being sent to the console
     */
    onDidSendMessage(message: unknown): void {
        const debugMessage = message as DebugMessage;
        if (!debugMessage) {
            return;
        }
        if (debugMessage.type === "event" && lifecycleEvents.has(debugMessage.event)) {
            this.logger?.trace(
                `Debug session ${this.id} sent "${debugMessage.event}": ${JSON.stringify(debugMessage.body)}`
            );
        }

        // https://github.com/swiftlang/vscode-swift/issues/2300
        // exit code 0 must still be forwarded or the test run never finishes
        if (debugMessage.event === "exited" && debugMessage.body.exitCode !== undefined) {
            this.exitCode = debugMessage.body.exitCode;
            this.exitHandler?.(debugMessage.body.exitCode);
        } else if (debugMessage.type === "event" && debugMessage.event === "output") {
            this.handleProcessOutput(debugMessage);
        }
    }

    /**
     * The debug adapter session is about to be stopped. Delete the session from
     * the tracker
     */
    onWillStopSession(): void {
        delete LoggingDebugAdapterTracker.debugSessionIdMap[this.id];
    }

    private handleProcessOutput(message: DebugMessage): void {
        if (this.ignoreConsoleOutput && message.body.category === "console") {
            return;
        }
        const output = message.body.output;
        if (this.cb) {
            this.cb(output);
        } else {
            this.output.push(output);
        }
    }
}
