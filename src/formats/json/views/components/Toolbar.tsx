import React from "react";
import {
  ArrowRightLeft,
  Code,
  Database,
  PanelLeft,
  Shuffle,
  WrapText,
} from "lucide-react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { Tab } from "../../../../types";
import { useToolbarActions } from "../../hooks/useToolbarActions";
import { CompareDropdown } from "./CompareDropdown";
import { ToolbarMenu } from "./ToolbarMenu";

export type Indentation = 2 | 4;

interface ToolbarProps {
  editor: monaco.editor.IStandaloneCodeEditor | null;
  tabId: string;
  addTab: (tab: Tab) => void;
  indentation: Indentation;
  onIndentationChange: (indentation: Indentation) => void;
  isTreeOpen: boolean;
  onToggleTree: () => void;
  isQueryOpen: boolean;
  onToggleQuery: () => void;
  /** Icon-only buttons for narrow panes. */
  compact?: boolean;
}

interface ToggleButtonProps {
  label: string;
  title: string;
  icon: React.ReactNode;
  isPressed: boolean;
  onClick: () => void;
  compact: boolean;
}

const ToggleButton: React.FC<ToggleButtonProps> = ({
  label,
  title,
  icon,
  isPressed,
  onClick,
  compact,
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`flex items-center gap-1 px-2 py-1 text-xs rounded transition-colors ${isPressed ? "bg-element-active text-info" : "text-main hover:bg-element-hover"}`}
    title={title}
    aria-label={compact ? label : undefined}
    aria-pressed={isPressed}
  >
    {icon}
    {!compact && <span>{label}</span>}
  </button>
);

export const Toolbar: React.FC<ToolbarProps> = ({
  editor,
  tabId,
  addTab,
  indentation,
  onIndentationChange,
  isTreeOpen,
  onToggleTree,
  isQueryOpen,
  onToggleQuery,
  compact = false,
}) => {
  const actions = useToolbarActions({ editor, tabId, addTab, indentation });

  // Picking an indentation applies it straight away.
  const selectIndentation = (spaces: Indentation) => {
    onIndentationChange(spaces);
    actions.format(spaces);
  };

  return (
    <div
      className="flex flex-wrap items-center gap-1 min-h-[40px] px-2 py-1 border-b border-base bg-surface-secondary"
      data-testid="json-toolbar"
    >
      <ToggleButton
        label="Tree"
        title="Toggle tree"
        icon={<PanelLeft size={14} />}
        isPressed={isTreeOpen}
        onClick={onToggleTree}
        compact={compact}
      />

      <div className="w-px h-5 bg-element mx-1" />

      <div className="flex items-center">
        <button
          type="button"
          onClick={() => actions.format(indentation)}
          className="flex items-center gap-1 px-2 py-1 text-xs text-main rounded hover:bg-element-hover transition-colors"
          title="Format JSON (Pretty Print)"
          aria-label={compact ? "Format" : undefined}
        >
          <WrapText size={14} />
          {!compact && <span>Format</span>}
        </button>
        <ToolbarMenu
          label={String(indentation)}
          title="Select indentation"
          sections={[
            {
              entries: ([2, 4] as const).map((spaces) => ({
                label: `${spaces} spaces`,
                isActive: indentation === spaces,
                onSelect: () => selectIndentation(spaces),
              })),
            },
          ]}
        />
      </div>

      <ToolbarMenu
        label="Transform"
        title="Transform JSON"
        icon={<Shuffle size={14} />}
        compact={compact}
        sections={actions.transformSections}
      />
      <ToolbarMenu
        label="Convert"
        title="Convert and export"
        icon={<ArrowRightLeft size={14} />}
        compact={compact}
        sections={actions.convertSections}
      />
      <ToolbarMenu
        label="Generate"
        title="Generate code and schema"
        icon={<Code size={14} />}
        compact={compact}
        sections={actions.generateSections}
      />
      <CompareDropdown {...actions.compare} compact={compact} />

      <div className="ml-auto">
        <ToggleButton
          label="Query"
          title="Toggle JMESPath Query Panel"
          icon={<Database size={14} />}
          isPressed={isQueryOpen}
          onClick={onToggleQuery}
          compact={compact}
        />
      </div>
    </div>
  );
};
