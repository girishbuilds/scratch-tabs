import type { Viewport } from "@xyflow/react";

/** The subset of a WheelEvent needed to classify the input device. */
export interface CanvasWheelSample {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  shiftKey: boolean;
  /** Legacy, non-standard; a multiple of 120 per notch on mouse wheels. */
  wheelDeltaY?: number;
}

const DOM_DELTA_PIXEL = 0;
const LEGACY_WHEEL_NOTCH = 120;
/** Trackpad momentum can emit notch-like values; keep trusting the trackpad briefly. */
export const TRACKPAD_LATCH_MS = 250;

const isMouseWheelNotch = (wheelDeltaY: number | undefined): boolean =>
  typeof wheelDeltaY === "number" &&
  wheelDeltaY !== 0 &&
  wheelDeltaY % LEGACY_WHEEL_NOTCH === 0;

/**
 * Builds a classifier that reports whether a wheel event is a two-finger
 * trackpad scroll. Pinch gestures (ctrlKey) and mouse wheels return false so
 * they keep their normal zoom behaviour.
 */
export const createTrackpadScrollDetector = (
  now: () => number = Date.now,
): ((sample: CanvasWheelSample) => boolean) => {
  let lastTrackpadAt = Number.NEGATIVE_INFINITY;

  return (sample) => {
    if (sample.ctrlKey || sample.shiftKey) return false;
    if (sample.deltaMode !== DOM_DELTA_PIXEL) return false;

    const timestamp = now();
    const recentlyTrackpad = timestamp - lastTrackpadAt < TRACKPAD_LATCH_MS;
    const hasHorizontalDelta = sample.deltaX !== 0;
    const hasWheelDelta = typeof sample.wheelDeltaY === "number";

    let isTrackpad: boolean;
    if (hasHorizontalDelta) {
      isTrackpad = true;
    } else if (hasWheelDelta) {
      isTrackpad = recentlyTrackpad || !isMouseWheelNotch(sample.wheelDeltaY);
    } else {
      isTrackpad = recentlyTrackpad || !Number.isInteger(sample.deltaY);
    }

    if (isTrackpad) lastTrackpadAt = timestamp;
    return isTrackpad;
  };
};

/** Moves the viewport so the canvas follows the fingers (natural scrolling). */
export const getTrackpadPanViewport = (
  viewport: Viewport,
  delta: Pick<CanvasWheelSample, "deltaX" | "deltaY">,
): Viewport => ({
  x: viewport.x - delta.deltaX,
  y: viewport.y - delta.deltaY,
  zoom: viewport.zoom,
});
