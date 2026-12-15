import React from "react";
import { Kbd } from "../Welcome/Kbd";
import { isMacPlatform } from "../Welcome/utils/welcomeUtils";

/** Shortcuts handled in useGlobalHotkeys, useScratchHotkey and useEditorActions. */
const getShortcuts = (): { keys: string; action: string }[] => {
  const mod = isMacPlatform() ? "Cmd" : "Ctrl";
  return [
    { keys: "Double-click", action: "New tab (on an empty part of the tab bar)" },
    { keys: "/", action: "Open the dev tools (when no tab is open)" },
    { keys: `${mod}+Shift+F`, action: "Search inside your tabs" },
    { keys: `${mod}+Shift+Y`, action: "Open the Global Scratchpad" },
    { keys: `${mod}+B`, action: "Show or hide the sidebar" },
    { keys: `${mod}+K`, action: "Format the document" },
    { keys: `${mod}+S`, action: "Download the tab as a file" },
    { keys: "Ctrl+Shift+-", action: "Go back to the previous tab" },
    { keys: "Ctrl+Shift+=", action: "Go forward again" },
    { keys: "F1", action: "Show every editor command" },
  ];
};

export const ShortcutList: React.FC = () => (
  <ul className="divide-y divide-base">
    {getShortcuts().map(({ keys, action }) => (
      <li key={keys} className="flex items-center justify-between gap-4 py-2.5 text-sm text-secondary">
        <span>{action}</span>
        <span className="flex-none">
          <Kbd>{keys}</Kbd>
        </span>
      </li>
    ))}
  </ul>
);
