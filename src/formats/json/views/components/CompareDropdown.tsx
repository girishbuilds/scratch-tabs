import React from "react";
import { Clipboard, FileJson, GitCompare, CheckCheck } from "lucide-react";
import { Tab } from "../../../../types";
import { ToolbarMenu, ToolbarMenuSection } from "./ToolbarMenu";

interface CompareDropdownProps {
  recentJsonTabs: Tab[];
  onCompareWithClipboard: () => void;
  onCompareWithTab: (tabId: string) => void;
  onCompareStructure: () => void;
  onEqualityCheck: () => void;
  compact?: boolean;
}

export const CompareDropdown: React.FC<CompareDropdownProps> = ({
  recentJsonTabs,
  onCompareWithClipboard,
  onCompareWithTab,
  onCompareStructure,
  onEqualityCheck,
  compact,
}) => {
  const sections: ToolbarMenuSection[] = [
    {
      entries: [
        {
          label: "With clipboard",
          icon: <Clipboard size={14} className="text-info" />,
          onSelect: onCompareWithClipboard,
        },
      ],
    },
    ...(recentJsonTabs.length > 0
      ? [
          {
            scrollable: true,
            entries: recentJsonTabs.map((tab) => ({
              id: tab.id,
              label: `With ${tab.title}`,
              title: `Compare with ${tab.title}`,
              icon: <FileJson size={14} className="text-success flex-shrink-0" />,
              onSelect: () => onCompareWithTab(tab.id),
            })),
          },
        ]
      : []),
    {
      entries: [
        {
          label: "Compare Structure",
          icon: <GitCompare size={14} className="text-info" />,
          onSelect: onCompareStructure,
        },
        {
          label: "Deep Equality Check",
          icon: <CheckCheck size={14} className="text-info" />,
          onSelect: onEqualityCheck,
        },
      ],
    },
  ];

  return (
    <ToolbarMenu
      label="Compare"
      title="Compare options"
      icon={<GitCompare size={14} />}
      sections={sections}
      compact={compact}
    />
  );
};
