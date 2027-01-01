import { act, renderHook } from "@testing-library/react";
import { APP_HEIGHT_VARIABLE, useKeyboardAwareHeight } from "../useKeyboardAwareHeight";

const mockEditor = {
  hasTextFocus: jest.fn(() => true),
  getPosition: jest.fn(() => ({ lineNumber: 40, column: 1 })),
  revealPositionInCenterIfOutsideViewport: jest.fn(),
};

jest.mock("../../stores/activeEditorStore", () => ({
  useActiveEditorStore: {
    getState: () => ({ activeLeftEditor: mockEditor, activeRightEditor: null }),
  },
}));

const FULL_HEIGHT = 664;
const KEYBOARD_OPEN_HEIGHT = 330;

class FakeViewport extends EventTarget {
  height = FULL_HEIGHT;
  scale = 1;
  resizeTo(height: number, scale = 1) {
    this.height = height;
    this.scale = scale;
    this.dispatchEvent(new Event("resize"));
  }
}

const appHeight = () =>
  document.documentElement.style.getPropertyValue(APP_HEIGHT_VARIABLE);

describe("useKeyboardAwareHeight", () => {
  const originalMatchMedia = window.matchMedia;
  let viewport: FakeViewport;

  const setup = (isCoarse: boolean) => {
    window.matchMedia = jest.fn().mockReturnValue({ matches: isCoarse });
    return renderHook(() => useKeyboardAwareHeight());
  };

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    viewport = new FakeViewport();
    Object.defineProperty(window, "visualViewport", { value: viewport, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: FULL_HEIGHT, configurable: true });
  });

  afterEach(() => {
    jest.useRealTimers();
    window.matchMedia = originalMatchMedia;
  });

  it("shrinks the app while the keyboard is open and restores it after", () => {
    setup(true);
    act(() => viewport.resizeTo(KEYBOARD_OPEN_HEIGHT));
    expect(appHeight()).toBe(`${KEYBOARD_OPEN_HEIGHT}px`);
    act(() => viewport.resizeTo(FULL_HEIGHT));
    expect(appHeight()).toBe("");
  });

  it("keeps the caret in view once the keyboard has opened", () => {
    setup(true);
    act(() => viewport.resizeTo(KEYBOARD_OPEN_HEIGHT));
    act(() => jest.runAllTimers());
    expect(mockEditor.revealPositionInCenterIfOutsideViewport).toHaveBeenCalledTimes(1);
  });

  it("ignores browser toolbars and pinch zoom", () => {
    setup(true);
    act(() => viewport.resizeTo(FULL_HEIGHT - 60));
    expect(appHeight()).toBe("");
    act(() => viewport.resizeTo(KEYBOARD_OPEN_HEIGHT, 2));
    expect(appHeight()).toBe("");
  });

  it("cleans up on unmount", () => {
    const { unmount } = setup(true);
    act(() => viewport.resizeTo(KEYBOARD_OPEN_HEIGHT));
    unmount();
    expect(appHeight()).toBe("");
  });

  it("does nothing on computers", () => {
    setup(false);
    act(() => viewport.resizeTo(KEYBOARD_OPEN_HEIGHT));
    act(() => jest.runAllTimers());
    expect(appHeight()).toBe("");
    expect(mockEditor.revealPositionInCenterIfOutsideViewport).not.toHaveBeenCalled();
  });
});
