import { useEffect, useRef } from "react";

type CloseHandler = { current: () => void };

/** Open dialogs, oldest first. Only the last one reacts to Escape. */
const openDialogs: CloseHandler[] = [];

/**
 * Closes a dialog with Escape. When dialogs are stacked, only the top one
 * closes. An Escape already handled inside the dialog (an editor closing its
 * suggestions, for example) is ignored.
 */
export function useEscapeToClose(onClose: () => void, isOpen = true): void {
  const handler = useRef(onClose);
  useEffect(() => {
    handler.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;

    openDialogs.push(handler);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if (openDialogs[openDialogs.length - 1] !== handler) return;
      // Marks the key as used, so a dialog underneath doesn't close as well
      event.preventDefault();
      handler.current();
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      openDialogs.splice(openDialogs.indexOf(handler), 1);
    };
  }, [isOpen]);
}
