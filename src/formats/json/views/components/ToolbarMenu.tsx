import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

export interface ToolbarMenuEntry {
  id?: string;
  label: string;
  onSelect: () => void;
  icon?: React.ReactNode;
  title?: string;
  isActive?: boolean;
}

export interface ToolbarMenuSection {
  heading?: string;
  entries: ToolbarMenuEntry[];
  /** Cap the section's height, for lists that grow with user data. */
  scrollable?: boolean;
}

interface ToolbarMenuProps {
  label: string;
  title: string;
  sections: ToolbarMenuSection[];
  icon?: React.ReactNode;
  /** Icon-only trigger for narrow panes. */
  compact?: boolean;
}

const MENU_WIDTH = 224;
const VIEWPORT_MARGIN = 8;

export const ToolbarMenu: React.FC<ToolbarMenuProps> = ({
  label,
  title,
  sections,
  icon,
  compact = false,
}) => {
  // Fixed positioning, so a narrow split pane can never clip the menu.
  const [position, setPosition] = useState<React.CSSProperties | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const isOpen = position !== null;
  const close = useCallback(() => setPosition(null), []);

  const toggle = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (isOpen) {
      close();
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const maxLeft = window.innerWidth - MENU_WIDTH - VIEWPORT_MARGIN;
    const top = rect.bottom + 4;
    setPosition({
      top,
      left: Math.max(VIEWPORT_MARGIN, Math.min(rect.left, maxLeft)),
      width: MENU_WIDTH,
      maxHeight: window.innerHeight - top - VIEWPORT_MARGIN,
    });
  };

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) close();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("resize", close);
    };
  }, [isOpen, close]);

  return (
    <div ref={containerRef}>
      <button
        type="button"
        onClick={toggle}
        className={`flex items-center gap-1 px-2 py-1 text-xs whitespace-nowrap rounded transition-colors text-main hover:bg-element-hover ${isOpen ? "bg-element-hover" : ""}`}
        title={title}
        aria-label={compact && icon ? label : undefined}
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        {icon}
        {!(compact && icon) && <span>{label}</span>}
        <ChevronDown size={12} className="text-muted" />
      </button>

      {isOpen && (
        <div
          role="menu"
          style={position}
          className="fixed z-50 overflow-y-auto custom-scrollbar bg-surface border border-base rounded-lg shadow-xl py-1"
        >
          {sections.map((section, index) => (
            <div
              key={section.heading ?? index}
              role="group"
              className={`${index > 0 ? "border-t border-base mt-1 pt-1" : ""} ${section.scrollable ? "max-h-48 overflow-y-auto custom-scrollbar" : ""}`}
            >
              {section.heading && (
                <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wide text-muted">
                  {section.heading}
                </div>
              )}
              {section.entries.map((entry) => (
                <button
                  key={entry.id ?? entry.label}
                  type="button"
                  role="menuitem"
                  title={entry.title}
                  onClick={() => {
                    close();
                    entry.onSelect();
                  }}
                  className={`w-full flex items-center gap-2 px-3 py-1.5 text-xs text-left hover:bg-element-hover transition-colors ${entry.isActive ? "text-info font-medium" : "text-main"}`}
                >
                  {entry.icon}
                  <span className="truncate">{entry.label}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
