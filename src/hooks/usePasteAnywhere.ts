import { useEffect } from "react";

const isEditable = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement &&
  (target.isContentEditable ||
    target.closest("input, textarea, select, [contenteditable='true'], [role='dialog']") !== null);

/**
 * Handles text pasted anywhere on the page while the component is mounted.
 *
 * A paste goes to the page body when nothing has focus, so an onPaste handler
 * on a container misses it until the user clicks inside. Pastes into fields and
 * dialogs are left alone.
 */
export function usePasteAnywhere(onPasteText: (text: string) => void): void {
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (event.defaultPrevented || isEditable(event.target)) return;
      const text = event.clipboardData?.getData("text");
      if (!text) return;
      event.preventDefault();
      onPasteText(text);
    };

    document.addEventListener("paste", handlePaste);
    return () => document.removeEventListener("paste", handlePaste);
  }, [onPasteText]);
}
