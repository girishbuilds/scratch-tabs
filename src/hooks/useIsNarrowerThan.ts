import { useLayoutEffect, useState } from "react";

/**
 * Whether `element` is narrower than `width`. Lets a view respond to its own
 * pane (split view, sidebar) instead of the window.
 */
export function useIsNarrowerThan(element: HTMLElement | null, width: number): boolean {
  const [isNarrower, setIsNarrower] = useState(false);

  useLayoutEffect(() => {
    if (!element) return;
    // A width of 0 means "not laid out" (hidden tab, jsdom), so keep the last answer.
    const update = (measured: number) => {
      if (measured > 0) setIsNarrower(measured < width);
    };
    // Measure before the first paint so panels don't appear and then vanish.
    update(element.getBoundingClientRect().width);
    const observer = new ResizeObserver(([entry]) => update(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, [element, width]);

  return isNarrower;
}
