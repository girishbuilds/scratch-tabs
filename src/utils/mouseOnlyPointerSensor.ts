import type { PointerEvent } from "react";
import { PointerSensor, type PointerSensorOptions } from "@dnd-kit/core";
import { isTouchDevice } from "./touchDevice";

/**
 * PointerSensor that leaves fingers to TouchSensor on touch devices.
 *
 * Touches also fire pointer events, so a plain PointerSensor starts a drag
 * after a few pixels and a swipe meant to scroll picks up a tab instead.
 */
export class MouseOnlyPointerSensor extends PointerSensor {
  static activators = PointerSensor.activators.map(({ eventName, handler }) => ({
    eventName,
    handler: (event: PointerEvent, options: PointerSensorOptions) =>
      event.nativeEvent.pointerType === "touch" && isTouchDevice()
        ? false
        : handler(event, options),
  }));
}
