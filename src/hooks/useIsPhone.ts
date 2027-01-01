import { useSyncExternalStore } from "react";
import { isPhone, PHONE_QUERY } from "../utils/touchDevice";

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia?.(PHONE_QUERY);
  query?.addEventListener?.("change", onChange);
  return () => query?.removeEventListener?.("change", onChange);
};

/** Whether the app runs on a phone. Always false with a mouse or trackpad. */
export const useIsPhone = (): boolean =>
  useSyncExternalStore(subscribe, isPhone, () => false);
