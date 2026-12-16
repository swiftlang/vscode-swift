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
import * as os from "os";
import { Locator, Page } from "playwright-core";

import { drawPointerAt, setPointerVisible } from "./pointer";
import { WINDOW_SIZE } from "./vscode";

/** How long to wait for the Swift extension to load a package, build it, or run its tests. */
export const SWIFT_TIMEOUT = 180_000;

/** How long the pointer takes to move to something before clicking it, in milliseconds. */
const POINTER_TRAVEL_TIME = 450;

/** How long the pointer rests on something before clicking it, so its hover state shows. */
const HOVER_TIME = 250;

/** How long the Quick Input box can take to act on an item that was picked, in milliseconds. */
const QUICK_INPUT_TIMEOUT = 10_000;

/** How long to wait between key presses when typing, in milliseconds. */
const TYPING_DELAY = 70;

/** How long to wait between steps when scrolling, in milliseconds. */
const SCROLL_STEP_INTERVAL = 120;

/** How long typed text stays on screen before it's accepted, so that it can be read. */
const READING_TIME = 300;

/** How often the pointer moves while it travels, in milliseconds: once a frame at 60 Hz. */
const POINTER_STEP_INTERVAL = 16;

/**
 * Drives the VS Code workbench like a person would: the pointer moves to what it clicks, and
 * text is typed a key at a time. This is the only place that knows about VS Code's DOM, so if a
 * new version of VS Code breaks a capture, fix it here.
 */
export class Workbench {
    /** Where the mouse is. Playwright doesn't report this, so it's tracked here. */
    private pointer = { x: WINDOW_SIZE.width / 2, y: WINDOW_SIZE.height / 2 };

    constructor(readonly page: Page) {}

    private get modifier(): string {
        return process.platform === "darwin" ? "Meta" : "Control";
    }

    private get quickInput(): Locator {
        return this.page.locator(".quick-input-widget input");
    }

    /**
     * Moves the mouse, and the pointer drawn in the page, to the given point like a person would:
     * it speeds up and slows down, follows a slight curve rather than a straight line, and takes
     * longer to go further.
     */
    async movePointer(x: number, y: number): Promise<void> {
        const start = { ...this.pointer };
        const distance = Math.hypot(x - start.x, y - start.y);
        if (distance < 1) {
            // Draw it anyway, in case the page has reloaded since it was last moved.
            await drawPointerAt(this.page, x, y);
            return;
        }
        const travelTime = Math.min(900, POINTER_TRAVEL_TIME * 0.5 + distance * 0.8);
        // The path is a quadratic Bézier curve, bent a little to one side by a control point
        // off the midpoint.
        const bend = Math.min(40, distance * 0.12);
        const control = {
            x: (start.x + x) / 2 - ((y - start.y) / distance) * bend,
            y: (start.y + y) / 2 + ((x - start.x) / distance) * bend,
        };
        const steps = Math.max(2, Math.round(travelTime / POINTER_STEP_INTERVAL));
        for (let step = 1; step <= steps; step++) {
            // Ease in and out (quadratically), so the pointer speeds up and then slows down.
            const progress = step / steps;
            const t = progress < 0.5 ? 2 * progress ** 2 : 1 - (-2 * progress + 2) ** 2 / 2;
            const point = {
                x: (1 - t) ** 2 * start.x + 2 * (1 - t) * t * control.x + t ** 2 * x,
                y: (1 - t) ** 2 * start.y + 2 * (1 - t) * t * control.y + t ** 2 * y,
            };
            await this.page.mouse.move(point.x, point.y);
            await drawPointerAt(this.page, point.x, point.y);
            await this.page.waitForTimeout(POINTER_STEP_INTERVAL);
        }
        this.pointer = { x, y };
    }

    /**
     * Moves the pointer to the middle of an element, pauses over it so its hover state shows,
     * and clicks it. If the element moves while the pointer is on its way, such as when a row is
     * added above it in a tree, the pointer follows it, as a person's would.
     */
    async click(locator: Locator, options: { timeout?: number } = {}): Promise<void> {
        await locator.waitFor({ state: "visible", timeout: options.timeout });
        await locator.scrollIntoViewIfNeeded();
        for (let attempt = 1; ; attempt++) {
            const box = await locator.boundingBox();
            if (box === null) {
                throw new Error(`Couldn't find where to click for ${locator}.`);
            }
            // Always move on the first attempt, even if the pointer is already over the element,
            // so that its hover state shows before the click. After that, stop once it's there.
            const { x, y } = this.pointer;
            if (
                attempt > 1 &&
                x >= box.x &&
                x <= box.x + box.width &&
                y >= box.y &&
                y <= box.y + box.height
            ) {
                break;
            }
            if (attempt > 3) {
                throw new Error(`${locator} kept moving, so it couldn't be clicked.`);
            }
            await this.movePointer(box.x + box.width / 2, box.y + box.height / 2);
            await this.page.waitForTimeout(HOVER_TIME);
        }
        await this.page.mouse.down();
        await this.page.mouse.up();
    }

    /** Moves the pointer to the middle of an element and leaves it there, to show its hover. */
    async hover(locator: Locator, options: { timeout?: number } = {}): Promise<void> {
        await locator.waitFor({ state: "visible", timeout: options.timeout });
        await locator.scrollIntoViewIfNeeded();
        const box = await locator.boundingBox();
        if (box === null) {
            throw new Error(`Couldn't find where to hover for ${locator}.`);
        }
        await this.movePointer(box.x + box.width / 2, box.y + box.height / 2);
    }

    /**
     * Scrolls the element under the pointer with the mouse wheel, a step at a time, like a
     * person reading down a page.
     */
    async scroll(locator: Locator, distance: number, steps = 10): Promise<void> {
        await this.hover(locator);
        for (let step = 0; step < steps; step++) {
            await this.page.mouse.wheel(0, distance / steps);
            await this.page.waitForTimeout(SCROLL_STEP_INTERVAL);
        }
    }

    /** Closes the active editor, whether it's in a tab or a floating window. */
    async closeEditor(): Promise<void> {
        await this.page.keyboard.press(`${this.modifier}+W`);
    }

    /** Types text into whatever has keyboard focus, a key at a time. */
    async type(text: string): Promise<void> {
        await this.page.keyboard.type(text, { delay: TYPING_DELAY });
    }

    /** Runs a command from the Command Palette, typing the given text to find it. */
    async runCommand(title: string, search = title): Promise<void> {
        await this.page.keyboard.press("F1");
        await this.quickInput.waitFor({ state: "visible" });
        await this.type(search);
        await this.pickQuickInputItem(title);
    }

    /** Opens a file in the workspace with Quick Open. */
    async openFile(relativePath: string): Promise<void> {
        const fileName = relativePath.split("/").pop() ?? relativePath;
        await this.page.keyboard.press(`${this.modifier}+P`);
        await this.quickInput.waitFor({ state: "visible" });
        await this.quickInput.fill(relativePath);
        await this.page
            .locator(".quick-input-list .monaco-list-row", { hasText: fileName })
            .first()
            .waitFor({ state: "visible" });
        await this.page.keyboard.press("Enter");
        await this.quickInput.waitFor({ state: "hidden" });
        await this.page
            .locator(".tabs-container .tab.active", { hasText: fileName })
            .waitFor({ state: "visible" });
    }

    /**
     * Shows the home folder as ~ in the Quick Input box from now on, so that paths in the folder
     * picker don't show the name of the account that made the capture. Only what the box
     * displays changes: VS Code keeps the full path, and the folder picker understands ~ anyway.
     * VS Code doesn't always set the box's text through its value property, so the text is
     * checked before each frame is drawn.
     */
    async showHomeAsTilde(): Promise<void> {
        await this.page.evaluate(home => {
            const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
            if (value?.get === undefined || value.set === undefined) {
                throw new Error("Couldn't find the value property of input elements.");
            }
            const { get, set } = value;
            const update = () => {
                const inputs = document.querySelectorAll<HTMLInputElement>(
                    ".quick-input-widget input"
                );
                for (const input of inputs) {
                    const text = get.call(input);
                    if (text.startsWith(home)) {
                        set.call(input, `~${text.slice(home.length)}`);
                    }
                }
                requestAnimationFrame(update);
            };
            update();
        }, os.homedir());
    }

    /** Clicks the first Quick Pick item containing the given text. */
    async pickQuickInputItem(text: string, timeout = SWIFT_TIMEOUT): Promise<void> {
        const item = this.page
            .locator(".quick-input-list .monaco-list-row", { hasText: text })
            .first();
        await this.click(item, { timeout });
        // Wait for the item to go, rather than the Quick Input box. Some commands, such as
        // File: Open Folder, reuse the box for what they show next, so it might not close.
        await item.waitFor({ state: "hidden", timeout: QUICK_INPUT_TIMEOUT });
    }

    /**
     * Waits for an input box or Quick Pick showing the given title or prompt, replaces its text
     * with the given value, a key at a time, and accepts it with Enter.
     */
    async answerQuickInput(prompt: string, value: string): Promise<void> {
        await this.page
            .locator(".quick-input-widget", { hasText: prompt })
            .waitFor({ state: "visible", timeout: SWIFT_TIMEOUT });
        await this.quickInput.waitFor({ state: "visible" });
        await this.quickInput.selectText();
        await this.type(value);
        await this.page.waitForTimeout(READING_TIME);
        await this.page.keyboard.press("Enter");
    }

    /** Clicks a button in a dialog, such as a modal message from the extension. */
    async clickDialogButton(label: string, timeout = SWIFT_TIMEOUT): Promise<void> {
        await this.click(
            this.page.locator(".monaco-dialog-box .monaco-button", { hasText: label }).first(),
            { timeout }
        );
    }

    /** Clicks a code lens, such as "Run" above a test or an executable's entry point. */
    async clickCodeLens(title: string, timeout = SWIFT_TIMEOUT): Promise<void> {
        await this.click(this.page.locator(".codelens-decoration a", { hasText: title }).first(), {
            timeout,
        });
    }

    /** Returns a button in the active editor's title bar, by its tooltip. */
    editorAction(label: string): Locator {
        return this.page.locator(`.editor-actions .action-label[aria-label^="${label}"]`).first();
    }

    /** Clicks a button in the active editor's title bar, by its tooltip. */
    async clickEditorAction(label: string, timeout = SWIFT_TIMEOUT): Promise<void> {
        await this.click(this.editorAction(label), { timeout });
    }

    /**
     * Returns the language status item in the status bar, the {} beside the language's name,
     * which shows the Swift toolchain when the pointer is over it.
     */
    get languageStatus(): Locator {
        return this.page.locator('.part.statusbar [id="status.languageStatus"]');
    }

    /** Clicks a button in a view's title bar, such as the Testing view's run buttons. */
    async clickViewAction(label: string, timeout = SWIFT_TIMEOUT): Promise<void> {
        await this.click(
            this.page
                .locator(`.part.sidebar .actions-container .action-label[aria-label^="${label}"]`)
                .first(),
            { timeout }
        );
    }

    /** Moves the cursor in the active editor to the given line, and optionally column. */
    async goToLine(line: number, column?: number): Promise<void> {
        await this.page.keyboard.press(`${this.modifier}+P`);
        await this.quickInput.waitFor({ state: "visible" });
        await this.quickInput.fill(column === undefined ? `:${line}` : `:${line}:${column}`);
        await this.page.keyboard.press("Enter");
        await this.quickInput.waitFor({ state: "hidden" });
    }

    /** Toggles a breakpoint on the line with the cursor in the active editor. */
    async toggleBreakpoint(): Promise<void> {
        await this.page.keyboard.press("F9");
    }

    /** Waits for text to appear anywhere in the window, such as in a terminal or a view. */
    async waitForText(text: string | RegExp, timeout = SWIFT_TIMEOUT): Promise<void> {
        await this.page.getByText(text).first().waitFor({ state: "visible", timeout });
    }

    /**
     * Returns the tree items whose accessible names start with the given words, as
     * startsWithWords describes. Case is ignored because SwiftPM lowercases some names, such as
     * the identities of local dependencies. Pass a view's title to only look in that view, which
     * matters when the same name appears in more than one, such as a target and its sources.
     */
    treeItem(name: string, view?: string): Locator {
        const scope =
            view === undefined
                ? this.page
                : this.page.locator(".pane", {
                      has: this.page.locator(".pane-header .title", {
                          hasText: startsWithWords(view),
                      }),
                  });
        return scope.getByRole("treeitem", { name: startsWithWords(name) });
    }

    /** Expands a tree item, optionally in a particular view, if it's collapsed. */
    async expandTreeItem(name: string, view?: string, timeout = SWIFT_TIMEOUT): Promise<void> {
        const item = this.treeItem(name, view).first();
        await item.waitFor({ state: "visible", timeout });
        if ((await item.getAttribute("aria-expanded")) === "false") {
            await this.click(item);
        }
    }

    /** Collapses a tree item, optionally in a particular view, if it's expanded. */
    async collapseTreeItem(name: string, view?: string, timeout = SWIFT_TIMEOUT): Promise<void> {
        const item = this.treeItem(name, view).first();
        await item.waitFor({ state: "visible", timeout });
        if ((await item.getAttribute("aria-expanded")) === "true") {
            await this.click(item);
        }
    }

    /** Expands the view, such as "Swift Project", whose title starts with the given words. */
    async expandView(title: string, timeout = SWIFT_TIMEOUT): Promise<void> {
        await this.setViewExpanded(title, true, timeout);
    }

    /** Collapses the view, such as the workspace folder, whose title starts with the given words. */
    async collapseView(title: string): Promise<void> {
        await this.setViewExpanded(title, false);
    }

    private async setViewExpanded(title: string, expanded: boolean, timeout?: number) {
        const header = this.page
            .locator(".pane-header", {
                has: this.page.locator(".title", { hasText: startsWithWords(title) }),
            })
            .first();
        await header.waitFor({ state: "visible", timeout });
        if ((await header.getAttribute("aria-expanded")) !== String(expanded)) {
            await this.click(header);
        }
    }

    /**
     * Shows a view container, such as "Testing" or "Run and Debug", by clicking its icon in the
     * activity bar. This is more stable across VS Code versions than the titles of commands.
     */
    async showViewContainer(name: string): Promise<void> {
        const icon = this.page
            .locator(`.part.activitybar .action-item a[aria-label^="${name}"]`)
            .first();
        await icon.waitFor({ state: "visible" });
        const item = icon.locator("xpath=..");
        // Clicking the icon of the container that's already showing would hide the sidebar.
        const isShowing =
            (await item.getAttribute("aria-selected")) === "true" ||
            ((await item.getAttribute("class")) ?? "").split(" ").includes("checked");
        if (!isShowing) {
            await this.click(icon);
        }
    }

    /** Hides the panel at the bottom of the window, which tasks open to show their output. */
    async hidePanel(): Promise<void> {
        const hide = this.page.locator(".part.panel .action-label[aria-label^='Hide Panel']");
        if (await hide.isVisible()) {
            await this.click(hide);
            await hide.waitFor({ state: "hidden" });
        }
    }

    /** Dismisses all notifications, so they don't appear in captures. */
    async clearNotifications(): Promise<void> {
        await this.page.keyboard.press("F1");
        await this.quickInput.waitFor({ state: "visible" });
        await this.quickInput.fill(">Notifications: Clear All Notifications");
        await this.page
            .locator(".quick-input-list .monaco-list-row", { hasText: "Clear All Notifications" })
            .first()
            .waitFor({ state: "visible" });
        await this.page.keyboard.press("Enter");
        await this.quickInput.waitFor({ state: "hidden" });
    }

    /**
     * Waits until the status bar has shown no progress, such as resolving packages or indexing,
     * for a couple of seconds, so that captures don't show work in progress.
     */
    async waitForIdle(timeout = SWIFT_TIMEOUT): Promise<void> {
        const busy = this.page.locator(
            ".part.statusbar .codicon-modifier-spin, .part.statusbar .codicon-loading"
        );
        const settleTime = 2000;
        const deadline = Date.now() + timeout;
        let idleSince: number | undefined;
        while (Date.now() < deadline) {
            if ((await busy.count()) === 0) {
                idleSince ??= Date.now();
                if (Date.now() - idleSince >= settleTime) {
                    return;
                }
            } else {
                idleSince = undefined;
            }
            await this.page.waitForTimeout(250);
        }
        throw new Error(`The status bar still showed progress after ${timeout / 1000} seconds.`);
    }

    /** Sets the width of the sidebar by dragging its edge, without showing the pointer. */
    async setSidebarWidth(width: number): Promise<void> {
        const sidebar = await this.page.locator(".part.sidebar").boundingBox();
        if (sidebar === null) {
            throw new Error("Couldn't find the sidebar.");
        }
        const edge = sidebar.x + sidebar.width;
        const y = sidebar.y + sidebar.height / 2;
        await setPointerVisible(this.page, false);
        await this.page.mouse.move(edge, y);
        await this.page.mouse.down();
        await this.page.mouse.move(sidebar.x + width, y, { steps: 10 });
        await this.page.mouse.up();
        this.pointer = { x: sidebar.x + width, y };
        await drawPointerAt(this.page, this.pointer.x, this.pointer.y);
        await setPointerVisible(this.page, true);
    }

    /**
     * Moves keyboard focus to the active editor without moving its cursor, so that the item last
     * clicked in a view no longer looks selected.
     */
    async focusEditor(): Promise<void> {
        await this.click(this.page.locator(".tabs-container .tab.active"));
    }

    /**
     * Moves the pointer to an empty part of the editor, out of the way of anything that would
     * show a hover when it's under the pointer.
     */
    async parkPointer(): Promise<void> {
        const editor = await this.page.locator(".part.editor").boundingBox();
        if (editor === null) {
            return;
        }
        await this.movePointer(editor.x + editor.width * 0.75, editor.y + editor.height - 30);
    }
}

/**
 * Returns a pattern for text that starts with the given words, ignoring case. "Vapor" matches
 * "Vapor" and "Vapor, 3 tests" but not "VaporTests".
 */
function startsWithWords(words: string): RegExp {
    const escaped = words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^${escaped}(?![\\w])`, "i");
}
