import { act, renderHook } from "@testing-library/react";
import {
  VIEWPORT_SAVE_DEBOUNCE_MS,
  useDebouncedViewportSave,
} from "../useDebouncedViewportSave";

describe("useDebouncedViewportSave", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("saves only the latest viewport after the quiet period", () => {
    const save = jest.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useDebouncedViewportSave(save));

    act(() => {
      result.current({ x: 1, y: 1, zoom: 1 });
      result.current({ x: 2, y: 2, zoom: 1 });
      result.current({ x: 3, y: 3, zoom: 1 });
    });
    expect(save).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(VIEWPORT_SAVE_DEBOUNCE_MS);
    });

    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ x: 3, y: 3, zoom: 1 });
  });

  it("restarts the quiet period on each change", () => {
    const save = jest.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useDebouncedViewportSave(save));

    act(() => {
      result.current({ x: 1, y: 0, zoom: 1 });
      jest.advanceTimersByTime(VIEWPORT_SAVE_DEBOUNCE_MS - 1);
      result.current({ x: 2, y: 0, zoom: 1 });
      jest.advanceTimersByTime(VIEWPORT_SAVE_DEBOUNCE_MS - 1);
    });
    expect(save).not.toHaveBeenCalled();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(save).toHaveBeenCalledWith({ x: 2, y: 0, zoom: 1 });
  });

  it("flushes a pending save on unmount", () => {
    const save = jest.fn().mockResolvedValue(undefined);
    const { result, unmount } = renderHook(() =>
      useDebouncedViewportSave(save),
    );

    act(() => {
      result.current({ x: 9, y: 9, zoom: 2 });
    });
    unmount();

    expect(save).toHaveBeenCalledWith({ x: 9, y: 9, zoom: 2 });
    act(() => {
      jest.advanceTimersByTime(VIEWPORT_SAVE_DEBOUNCE_MS * 2);
    });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("does not save on unmount when nothing is pending", () => {
    const save = jest.fn().mockResolvedValue(undefined);
    const { unmount } = renderHook(() => useDebouncedViewportSave(save));
    unmount();

    expect(save).not.toHaveBeenCalled();
  });

  it("uses the latest save callback", () => {
    const first = jest.fn().mockResolvedValue(undefined);
    const second = jest.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      ({ save }) => useDebouncedViewportSave(save),
      { initialProps: { save: first } },
    );

    act(() => {
      result.current({ x: 1, y: 1, zoom: 1 });
    });
    rerender({ save: second });
    act(() => {
      jest.advanceTimersByTime(VIEWPORT_SAVE_DEBOUNCE_MS);
    });

    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
