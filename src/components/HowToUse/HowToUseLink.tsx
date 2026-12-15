import React from "react";
import { BookOpen } from "../Icons";
import { useModalStore } from "../../stores/modalStore";

/** Opens the guide from screens where the menu is missing or easy to overlook. */
export const HowToUseLink: React.FC = () => {
  const openHowToUseModal = useModalStore((state) => state.openHowToUseModal);

  return (
    <button
      type="button"
      data-testid="how-to-use-link"
      onClick={openHowToUseModal}
      // Double-clicking the page behind this creates a tab
      onDoubleClick={(event) => event.stopPropagation()}
      className="mb-6 md:-mt-4 inline-flex items-center gap-2 rounded text-sm text-secondary underline underline-offset-4 transition-colors hover:text-main focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <BookOpen size={14} />
      New here? See how to use Scratch Tabs
    </button>
  );
};
