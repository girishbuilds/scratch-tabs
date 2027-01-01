import type { PointerEvent } from "react";
import { MouseOnlyPointerSensor } from "../mouseOnlyPointerSensor";

const setPointer = (isCoarse: boolean) => {
  window.matchMedia = jest.fn().mockReturnValue({ matches: isCoarse });
};

const activates = (pointerType: string): boolean => {
  const nativeEvent = { isPrimary: true, button: 0, pointerType };
  return MouseOnlyPointerSensor.activators[0].handler(
    { nativeEvent } as unknown as PointerEvent,
    {},
  );
};

describe("MouseOnlyPointerSensor", () => {
  const originalMatchMedia = window.matchMedia;
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
  });

  it("ignores fingers on touch devices", () => {
    setPointer(true);
    expect(activates("touch")).toBe(false);
  });

  it("still drags with a mouse or pen on touch devices", () => {
    setPointer(true);
    expect(activates("mouse")).toBe(true);
    expect(activates("pen")).toBe(true);
  });

  it("behaves like PointerSensor on computers, touchscreens included", () => {
    setPointer(false);
    expect(activates("mouse")).toBe(true);
    expect(activates("touch")).toBe(true);
  });
});
