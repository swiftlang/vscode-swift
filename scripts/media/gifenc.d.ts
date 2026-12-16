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

// Type declarations for the parts of the gifenc package (https://github.com/mattdesl/gifenc)
// used by the media capture script. The package doesn't ship its own types.
declare module "gifenc" {
    export type Palette = number[][];
    export type ColorFormat = "rgb565" | "rgb444" | "rgba4444";

    export interface FrameOptions {
        palette?: Palette;
        delay?: number;
        repeat?: number;
        transparent?: boolean;
        transparentIndex?: number;
        dispose?: number;
    }

    export interface Encoder {
        writeFrame(index: Uint8Array, width: number, height: number, options?: FrameOptions): void;
        finish(): void;
        bytes(): Uint8Array;
    }

    export function GIFEncoder(): Encoder;

    export function quantize(
        rgba: Uint8Array | Uint8ClampedArray,
        maxColors: number,
        options?: { format?: ColorFormat }
    ): Palette;

    export function applyPalette(
        rgba: Uint8Array | Uint8ClampedArray,
        palette: Palette,
        format?: ColorFormat
    ): Uint8Array;
}
