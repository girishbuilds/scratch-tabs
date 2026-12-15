import React from "react";
import { NotebookPen } from "lucide-react";
import { ClipboardPlus, Extension, Layers, LucideIcon, Menu, Plus } from "../Icons";
import { FormattedText } from "./FormattedText";

const AREAS = [
  { name: "Sidebar", purpose: "Your workspaces and their tabs. Import, export and storage are at the bottom." },
  { name: "Tabs", purpose: "Double-click an empty space to add one. **Right-click a tab** to compare, split, share, download or transform it." },
  { name: "Top-right buttons", purpose: "Create things and open tools. Each one is explained below." },
  { name: "Editor", purpose: "Your content. **Right-click** for Quick Transform and other actions." },
  { name: "Bottom bar", purpose: "Change the format, switch between Text View and Smart View, search your tabs and change the theme." },
];

const TOP_RIGHT_BUTTONS: { icon: LucideIcon; name: string; purpose: string }[] = [
  { icon: Plus, name: "New tab", purpose: "Start with an empty tab" },
  { icon: ClipboardPlus, name: "Import from Paste", purpose: "New tab from whatever you copied" },
  { icon: Layers, name: "Canvas", purpose: "Lay out notes, code and images on a board" },
  { icon: Extension, name: "Developer Tool", purpose: "Open one of 35+ built-in tools" },
  { icon: NotebookPen, name: "Global Scratchpad", purpose: "Quick notes you can reach from any workspace" },
  { icon: Menu, name: "Menu", purpose: "This guide, what's new and feedback" },
];

const Marker: React.FC<{ area: number }> = ({ area }) => (
  <span className="flex h-5 w-5 flex-none items-center justify-center rounded-full bg-emerald-600 font-mono text-xs font-semibold text-white">
    {area}
  </span>
);

/** A simplified drawing of the app, so it works offline and follows the theme. */
const ScreenDrawing: React.FC = () => (
  <div
    aria-hidden="true"
    className="flex h-56 overflow-hidden rounded border border-base bg-canvas text-xs text-secondary"
  >
    <div className="flex w-1/5 flex-col gap-2 border-r border-base bg-surface p-2">
      <Marker area={1} />
      <div className="h-2 w-4/5 rounded bg-muted/25" />
      <div className="h-2 w-3/5 rounded bg-muted/25" />
      <div className="h-2 w-2/3 rounded bg-muted/25" />
    </div>
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-base bg-surface px-2 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <Marker area={2} />
          <span className="truncate rounded bg-muted/25 px-2 py-1 text-main">orders.csv</span>
        </div>
        <div className="flex items-center gap-2 text-main">
          <Marker area={3} />
          {TOP_RIGHT_BUTTONS.map(({ icon: Icon, name }) => (
            <Icon key={name} size={14} className="hidden sm:block" />
          ))}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-3">
        <Marker area={4} />
        <div className="h-2 w-2/5 rounded bg-muted/25" />
        <div className="h-2 w-3/5 rounded bg-muted/25" />
        <div className="h-2 w-1/2 rounded bg-muted/25" />
      </div>
      <div className="flex items-center gap-2 border-t border-base bg-surface px-2 py-1.5">
        <Marker area={5} />
        <span className="truncate">CSV / TSV</span>
        <span className="truncate rounded bg-muted/25 px-2 py-0.5 text-main">Text View | Smart View</span>
      </div>
    </div>
  </div>
);

export const ScreenMap: React.FC = () => (
  <div className="space-y-5">
    <ScreenDrawing />
    <ol className="space-y-2.5">
      {AREAS.map(({ name, purpose }, index) => (
        <li key={name} className="flex gap-3 text-sm text-secondary">
          <Marker area={index + 1} />
          <span>
            <strong className="font-semibold text-main">{name}:</strong> <FormattedText text={purpose} />
          </span>
        </li>
      ))}
    </ol>
    <div>
      <h4 className="mb-2 text-sm font-semibold text-main">The top-right buttons</h4>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {TOP_RIGHT_BUTTONS.map(({ icon: Icon, name, purpose }) => (
          <li key={name} className="flex items-start gap-3 rounded border border-base bg-element p-3">
            <Icon size={16} className="mt-0.5 flex-none text-main" />
            <span className="text-sm text-secondary">
              <strong className="block font-semibold text-main">{name}</strong>
              {purpose}
            </span>
          </li>
        ))}
      </ul>
    </div>
  </div>
);
