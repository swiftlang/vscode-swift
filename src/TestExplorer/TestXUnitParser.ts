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
import * as xml2js from "xml2js";

import { SwiftLogger } from "../logging/SwiftLogger";
import { ITestRunState } from "./TestParsers/TestRunState";

interface TestResults {
    tests: number;
    failures: number;
    errors: number;
}

interface XUnitFailure {
    $?: { message?: string };
}

interface XUnitTestCase {
    $: { classname: string; name: string; time: number };
    failure?: XUnitFailure[];
}

interface XUnitTestSuite {
    $: { name: string; errors: string; failures: string; tests: string; time: string };
    testcase: XUnitTestCase[];
}

interface XUnitTestSuites {
    testsuite: XUnitTestSuite[];
}

interface XUnit {
    testsuites: XUnitTestSuites;
}

export class TestXUnitParser {
    async parse(
        buffer: string,
        runState: ITestRunState,
        logger: SwiftLogger
    ): Promise<TestResults | undefined> {
        logger.trace(`Parsing ${buffer.length} chars of xUnit XML`, { label: "TestXUnitParser" });
        const xml = await xml2js.parseStringPromise(buffer);
        try {
            const results = await this.parseXUnit(xml, runState);
            logger.trace(
                `Parsed xUnit results: ${results.tests} tests, ${results.failures} failures, ${results.errors} errors`,
                { label: "TestXUnitParser" }
            );
            return results;
        } catch (error) {
            // ignore error
            logger.error(`Error parsing xUnit output: ${error}`);
            return undefined;
        }
    }

    async parseXUnit(xUnit: XUnit, runState: ITestRunState): Promise<TestResults> {
        let tests = 0;
        let failures = 0;
        let errors = 0;
        xUnit.testsuites.testsuite.forEach(testsuite => {
            const suiteFailures = parseInt(testsuite.$.failures);
            failures += suiteFailures;
            tests = tests + parseInt(testsuite.$.tests);
            errors += parseInt(testsuite.$.errors);

            let className: string | undefined;
            testsuite.testcase.forEach(testcase => {
                className = testcase.$.classname;
                const id = `${className}/${testcase.$.name}`;
                const index = runState.getTestItemIndex(id, undefined);

                // A failure may be present in xUnit without a parseable diagnostic on stdout.
                // Preserve the more detailed console diagnostic if it was already recorded.
                if (testcase.failure?.length && !runState.hasRecordedFailure(index)) {
                    runState.recordIssue(
                        index,
                        testcase.failure[0].$?.message ?? "Test Failed",
                        false
                    );
                }
                runState.completed(index, { duration: testcase.$.time });
            });

            if (className !== undefined) {
                if (className && suiteFailures === 0) {
                    runState.passedSuite(className);
                } else if (className) {
                    runState.failedSuite(className);
                }
            }
        });
        return { tests: tests, failures: failures, errors: errors };
    }
}
