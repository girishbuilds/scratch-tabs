import { useCallback, useEffect, useRef } from "react";
import type { Viewport } from "@xyflow/react";

export const VIEWPORT_SAVE_DEBOUNCE_MS = 200;

/**
 * Coalesces rapid viewport changes (e.g. continuous trackpad panning) into one
 * trailing save, and flushes any pending save on unmount.
 */
export const useDebouncedViewportSave = (
  save: (viewport: Viewport) => Promise<void>,
  delayMs: number = VIEWPORT_SAVE_DEBOUNCE_MS,
): ((viewport: Viewport) => void) => {
  const saveRef = useRef(save);
  const pendingRef = useRef<Viewport | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  const flush = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (pending) void saveRef.current(pending);
  }, []);

  useEffect(() => flush, [flush]);

  return useCallback(
    (viewport: Viewport) => {
      pendingRef.current = viewport;
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(flush, delayMs);
    },
    [delayMs, flush],
  );
};
