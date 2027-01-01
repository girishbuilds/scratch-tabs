import { useEffect } from "react";
import { useActiveEditorStore } from "../stores/activeEditorStore";
import { isTouchDevice } from "../utils/touchDevice";

/** Read by `.app-shell` in index.css. */
export const APP_HEIGHT_VARIABLE = "--app-height";

/** Smaller changes come from browser toolbars, not the on-screen keyboard. */
const KEYBOARD_MIN_HEIGHT_PX = 120;
const SETTLE_DELAY_MS = 100;

const revealFocusedCaret = () => {
  const { activeLeftEditor, activeRightEditor } = useActiveEditorStore.getState();
  for (const editor of [activeLeftEditor, activeRightEditor]) {
    const position = editor?.hasTextFocus() ? editor.getPosition() : null;
    if (position) editor?.revealPositionInCenterIfOutsideViewport(position);
  }
};

/** Undo the page shift iOS applies on focus, unless that would hide the focused field. */
const resetPageShift = (visibleHeight: number) => {
  if (window.scrollY === 0) return;
  const focusedBottom = document.activeElement?.getBoundingClientRect().bottom ?? 0;
  if (focusedBottom + window.scrollY <= visibleHeight) window.scrollTo(0, 0);
};

/**
 * Keeps the app above the on-screen keyboard on touch devices.
 *
 * iOS lays the keyboard over the page without resizing it, so the app height
 * follows the visual viewport while the keyboard is open. Does nothing on
 * devices whose primary input is a mouse or trackpad.
 */
export const useKeyboardAwareHeight = (): void => {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport || !isTouchDevice()) return;

    const rootStyle = document.documentElement.style;
    let settledHeight = viewport.height;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;

    const handleSettled = () => {
      const shrunkBy = settledHeight - viewport.height;
      settledHeight = viewport.height;
      if (shrunkBy < KEYBOARD_MIN_HEIGHT_PX) return;
      revealFocusedCaret();
      resetPageShift(viewport.height);
    };

    const handleResize = () => {
      // Pinch zoom also shrinks the visual viewport; leave the layout alone then.
      if (viewport.scale > 1.01) return;

      const coveredHeight = window.innerHeight - viewport.height;
      if (coveredHeight >= KEYBOARD_MIN_HEIGHT_PX) {
        rootStyle.setProperty(APP_HEIGHT_VARIABLE, `${viewport.height}px`);
      } else {
        rootStyle.removeProperty(APP_HEIGHT_VARIABLE);
      }

      clearTimeout(settleTimer);
      settleTimer = setTimeout(handleSettled, SETTLE_DELAY_MS);
    };

    viewport.addEventListener("resize", handleResize);
    return () => {
      clearTimeout(settleTimer);
      viewport.removeEventListener("resize", handleResize);
      rootStyle.removeProperty(APP_HEIGHT_VARIABLE);
    };
  }, []);
};
