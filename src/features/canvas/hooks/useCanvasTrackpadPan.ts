import { useEffect, type RefObject } from "react";
import type { Viewport } from "@xyflow/react";
import {
  createTrackpadScrollDetector,
  getTrackpadPanViewport,
} from "../utils/canvasWheelGesture";

const PANE_SELECTOR = ".react-flow__renderer";
const WHEEL_OPT_OUT_SELECTOR = ".nowheel";

interface UseCanvasTrackpadPanOptions {
  rootRef: RefObject<HTMLElement | null>;
  getViewport: () => Viewport | null;
  setViewport: (viewport: Viewport) => void;
}

const isPanSurface = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  target.closest(PANE_SELECTOR) !== null &&
  target.closest(WHEEL_OPT_OUT_SELECTOR) === null;

/**
 * Makes two-finger trackpad scrolling pan the canvas in both axes. Pinch and
 * mouse-wheel events are left untouched so React Flow keeps zooming for them.
 */
export const useCanvasTrackpadPan = ({
  rootRef,
  getViewport,
  setViewport,
}: UseCanvasTrackpadPanOptions): void => {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const isTrackpadScroll = createTrackpadScrollDetector();
    const handleWheel = (event: WheelEvent) => {
      if (!isPanSurface(event.target)) return;
      if (
        !isTrackpadScroll({
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          deltaMode: event.deltaMode,
          ctrlKey: event.ctrlKey,
          shiftKey: event.shiftKey,
          wheelDeltaY: (event as WheelEvent & { wheelDeltaY?: number })
            .wheelDeltaY,
        })
      ) {
        return;
      }
      const viewport = getViewport();
      if (!viewport) return;

      // Capture phase + stopPropagation keeps React Flow's zoom-on-scroll away.
      event.preventDefault();
      event.stopPropagation();
      setViewport(getTrackpadPanViewport(viewport, event));
    };

    root.addEventListener("wheel", handleWheel, {
      capture: true,
      passive: false,
    });
    return () => root.removeEventListener("wheel", handleWheel, true);
  }, [rootRef, getViewport, setViewport]);
};
