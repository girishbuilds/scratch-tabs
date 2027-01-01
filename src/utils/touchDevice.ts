/**
 * Media queries behind the touch-only behaviour.
 *
 * Both require a coarse primary pointer, so a computer with a mouse or trackpad
 * never matches, however narrow its window is.
 *
 * Keep PHONE_QUERY in sync with the `phone` variant in tailwind.config.js.
 */
export const TOUCH_QUERY = "(pointer: coarse)";

/** Phones in portrait, or in landscape (wide, but very short). */
export const PHONE_QUERY =
  "(pointer: coarse) and (max-width: 767.98px), (pointer: coarse) and (max-width: 960px) and (max-height: 500px)";

const matches = (query: string): boolean =>
  typeof window !== "undefined" && window.matchMedia?.(query).matches === true;

/** True when a finger is the primary input (phones and tablets). */
export const isTouchDevice = (): boolean => matches(TOUCH_QUERY);

/** True on phone-sized touch devices. */
export const isPhone = (): boolean => matches(PHONE_QUERY);
