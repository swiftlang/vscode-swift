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
import { writeFile } from "fs/promises";
import { GIFEncoder, Palette, applyPalette, quantize } from "gifenc";
import { Locator, Page } from "playwright-core";
import { PNG } from "pngjs";

import { setPointerVisible } from "./pointer";
import { WINDOW_SIZE } from "./vscode";

/** The highest frame rate kept in recordings. Faster frames are merged into their neighbors. */
const MAX_FRAMES_PER_SECOND = 15;

/** How long the last frame of a recording is shown before the GIF loops. */
const FINAL_FRAME_DURATION_MS = 2500;

/**
 * The longest any other frame is shown, in milliseconds. Pauses longer than this, such as
 * waiting for a build, are shortened so that recordings don't drag.
 */
const MAX_FRAME_DURATION_MS = 2000;

/** How many times as fast as it happened a fast-forwarded part plays back, by default. */
const DEFAULT_FAST_FORWARD_SPEED = 8;

/**
 * The shortest delay to give a frame, in milliseconds. Browsers show GIF frames with shorter
 * delays for 100 ms instead, which would make quick movements play slowly.
 */
const MIN_FRAME_DELAY_MS = 20;

/** The palette index reserved for pixels that haven't changed since the previous frame. */
const UNCHANGED_INDEX = 255;

/** GIF's disposal method that leaves a frame on screen underneath the next one. */
const DISPOSE_KEEP_FRAME = 1;

/** About how many pixels, from all frames together, the palette is built from. */
const PALETTE_SAMPLE_COUNT = 2_000_000;

/**
 * A frame as Chromium's screencast sent it. Its time is in seconds since the epoch, on the same
 * clock as Date.now(), which is what fastForward uses to mark where it starts and ends.
 */
interface CapturedFrame {
    png: Buffer;
    capturedAt: number;
}

/** A frame of the finished recording. */
interface Frame {
    png: Buffer;
    /** When the frame is shown, in seconds from the start of the recording. */
    shownAt: number;
}

/** A part of a recording that plays back faster than it happened, in seconds since the epoch. */
interface FastForward {
    start: number;
    end: number;
    speed: number;
}

/** Lets a scenario control how its recording plays back. */
export interface Recording {
    /**
     * Runs an action, such as waiting for a long test run, and speeds up that part of the
     * recording by the given factor.
     */
    fastForward<T>(action: () => Promise<T>, speed?: number): Promise<T>;

    /**
     * Sets how long the last frame is shown before the GIF loops, in milliseconds, for
     * recordings that end on something worth reading. Defaults to FINAL_FRAME_DURATION_MS.
     */
    holdLastFrame(duration: number): void;
}

export interface ScreenshotOptions {
    /** What the screenshot shows: the smallest area around all of these, plus the padding. */
    around: Locator[];
    /** The space around them, in CSS pixels. */
    padding?: number;
    /** Whether to show the pointer, such as to show what's being hovered over. */
    showPointer?: boolean;
}

/**
 * Saves a PNG screenshot of part of the window, at the window's device scale, so that it's sharp
 * when the scenario sets deviceScaleFactor.
 */
export async function captureScreenshot(
    page: Page,
    file: string,
    { around, padding = 16, showPointer = false }: ScreenshotOptions
): Promise<void> {
    const boxes = await Promise.all(around.map(locator => locator.boundingBox()));
    if (boxes.length === 0 || boxes.some(box => box === null)) {
        throw new Error("Couldn't find everything the screenshot should show.");
    }
    const visible = boxes as NonNullable<(typeof boxes)[number]>[];
    const left = Math.max(0, Math.min(...visible.map(box => box.x)) - padding);
    const top = Math.max(0, Math.min(...visible.map(box => box.y)) - padding);
    const right = Math.min(
        WINDOW_SIZE.width,
        Math.max(...visible.map(box => box.x + box.width)) + padding
    );
    const bottom = Math.min(
        WINDOW_SIZE.height,
        Math.max(...visible.map(box => box.y + box.height)) + padding
    );
    await setPointerVisible(page, showPointer);
    try {
        await writeFile(
            file,
            await page.screenshot({
                clip: { x: left, y: top, width: right - left, height: bottom - top },
                scale: "device",
                animations: "disabled",
            })
        );
    } finally {
        await setPointerVisible(page, true);
    }
}

/**
 * Records the window while running the given action and saves the recording as a GIF.
 *
 * Frames come from Chromium's screencast, which only sends a frame when the window changes, so
 * each frame is shown for as long as the window looked like that, up to MAX_FRAME_DURATION_MS.
 */
export async function captureRecording(
    page: Page,
    file: string,
    action: (recording: Recording) => Promise<void>
): Promise<void> {
    const frames: CapturedFrame[] = [];
    const fastForwards: FastForward[] = [];
    let finalFrameDuration = FINAL_FRAME_DURATION_MS;
    const session = await page.context().newCDPSession(page);
    session.on("Page.screencastFrame", event => {
        frames.push({
            png: Buffer.from(event.data, "base64"),
            capturedAt: event.metadata.timestamp ?? Date.now() / 1000,
        });
        // Chromium only sends the next frame once this one is acknowledged. The window can close
        // while an acknowledgement is on its way, which doesn't matter.
        session.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => {});
    });
    await session.send("Page.startScreencast", {
        format: "png",
        maxWidth: WINDOW_SIZE.width,
        maxHeight: WINDOW_SIZE.height,
    });
    const recording: Recording = {
        async fastForward(fastAction, speed = DEFAULT_FAST_FORWARD_SPEED) {
            const start = Date.now() / 1000;
            try {
                return await fastAction();
            } finally {
                fastForwards.push({ start, end: Date.now() / 1000, speed });
            }
        },
        holdLastFrame(duration) {
            finalFrameDuration = duration;
        },
    };
    try {
        await action(recording);
    } finally {
        await session.send("Page.stopScreencast");
        await session.detach();
    }
    const kept = limitFrameRate(toPlaybackTimes(frames, fastForwards));
    await writeFile(file, encodeGif(kept, finalFrameDuration));
}

/**
 * Converts the times frames were captured to the times they're shown in the recording: parts
 * that were fast-forwarded play back faster, and no frame is held longer than the maximum.
 */
function toPlaybackTimes(frames: CapturedFrame[], fastForwards: FastForward[]): Frame[] {
    // The time from the start of the recording, with fast-forwarded parts shortened.
    const shortened = (time: number) =>
        fastForwards.reduce((result, { start, end, speed }) => {
            const overlap = Math.max(0, Math.min(time, end) - start);
            return result - overlap * (1 - 1 / speed);
        }, time);
    let playback = 0;
    return frames.map((frame, index) => {
        if (index > 0) {
            const gap = shortened(frame.capturedAt) - shortened(frames[index - 1].capturedAt);
            playback += Math.min(gap, MAX_FRAME_DURATION_MS / 1000);
        }
        return { png: frame.png, shownAt: playback };
    });
}

/** Drops frames that arrive faster than MAX_FRAMES_PER_SECOND, always keeping the last frame. */
function limitFrameRate(frames: Frame[]): Frame[] {
    const minimumInterval = 1 / MAX_FRAMES_PER_SECOND;
    const kept: Frame[] = [];
    frames.forEach((frame, index) => {
        // Compare with the last frame kept, not the one before this, so that continuous motion,
        // such as the pointer moving, is thinned out rather than dropped entirely.
        const previous = kept.at(-1);
        if (
            previous === undefined ||
            index === frames.length - 1 ||
            frame.shownAt - previous.shownAt >= minimumInterval
        ) {
            kept.push(frame);
        }
    });
    return kept;
}

/**
 * Encodes the frames as a GIF that loops. Each frame is shown until the next one's time, and the
 * last for finalFrameDuration milliseconds.
 */
function encodeGif(frames: Frame[], finalFrameDuration: number): Buffer {
    if (frames.length === 0) {
        throw new Error("The recording didn't capture any frames.");
    }
    const colors = buildPalette(frames);
    // Map pixels to the colors alone, so that no pixel is given the index reserved for unchanged
    // pixels. Its entry is black, and would otherwise be the closest match for black pixels,
    // such as the background of the documentation preview, so they'd never be redrawn.
    const palette: Palette = [...colors, [0, 0, 0]];
    const gif = GIFEncoder();
    let previous: Uint8Array | undefined;
    frames.forEach((frame, index) => {
        const image = PNG.sync.read(frame.png);
        const current = applyPalette(image.data, colors);
        const next = frames[index + 1];
        const delay = next
            ? Math.max(MIN_FRAME_DELAY_MS, Math.round((next.shownAt - frame.shownAt) * 1000))
            : finalFrameDuration;
        if (previous === undefined || previous.length !== current.length) {
            gif.writeFrame(current, image.width, image.height, { palette, delay });
        } else {
            // Mark pixels that match the previous frame as transparent, and keep the previous
            // frame on screen underneath. Long runs of unchanged pixels compress very well.
            const changes = current.map((value, pixel) =>
                value === previous![pixel] ? UNCHANGED_INDEX : value
            );
            gif.writeFrame(changes, image.width, image.height, {
                delay,
                transparent: true,
                transparentIndex: UNCHANGED_INDEX,
                dispose: DISPOSE_KEEP_FRAME,
            });
        }
        previous = current;
    });
    gif.finish();
    return Buffer.from(gif.bytes());
}

/**
 * Builds one palette for the whole recording from a sample of every frame, so that colors don't
 * shift between frames. It has one entry fewer than a GIF allows, leaving the last for unchanged
 * pixels.
 *
 * Each frame is sampled at a different offset, so that together the samples cover every part of
 * the window. Sampling the same pixels in every frame can miss small things entirely, such as
 * the orange Swift file icons, which would then be drawn in the nearest color in the palette.
 */
function buildPalette(frames: Frame[]): Palette {
    const samplesPerFrame = Math.ceil(PALETTE_SAMPLE_COUNT / frames.length);
    const chunks: Uint8Array[] = [];
    frames.forEach((frame, index) => {
        const { data } = PNG.sync.read(frame.png);
        const pixelCount = data.length / 4;
        const step = Math.max(1, Math.floor(pixelCount / samplesPerFrame));
        const chunk = new Uint8Array(Math.ceil(pixelCount / step) * 4);
        let length = 0;
        for (let pixel = index % step; pixel < pixelCount; pixel += step) {
            chunk.set(data.subarray(pixel * 4, pixel * 4 + 3), length);
            chunk[length + 3] = 255;
            length += 4;
        }
        chunks.push(chunk.subarray(0, length));
    });
    const samples = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
    let offset = 0;
    for (const chunk of chunks) {
        samples.set(chunk, offset);
        offset += chunk.length;
    }
    const palette = quantize(samples, UNCHANGED_INDEX);
    while (palette.length < UNCHANGED_INDEX) {
        palette.push([0, 0, 0]);
    }
    return palette;
}
