import React, { useEffect, useMemo, useRef, useState } from "react";
import { XCircle, Sparkles, BarChart3 } from "lucide-react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { parse as parseWithSourceMap } from "json-source-map";
import { Tab } from "../../../../types";
import { useDebounce } from "../../../../hooks/useDebounce";
import { analyzeJson } from "../../utils/jsonAnalyzer";
import { findPathAtOffset } from "../../utils/findPathAtOffset";
import { Insights } from "./Insights";

// Parsing with a source map on every edit gets slow beyond this.
const MAX_PATH_TRACKING_LENGTH = 2_000_000;
const PATH_UPDATE_DELAY_MS = 150;
const COPIED_FEEDBACK_MS = 1200;

/**
 * Shows the JSON path under the cursor. It writes to the DOM directly, because
 * cursor position must not live in React state.
 */
const CursorPath: React.FC<{ editor: monaco.editor.IStandaloneCodeEditor | null }> = ({ editor }) => {
  const [element, setElement] = useState<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!editor || !element) return;

    let timer: ReturnType<typeof setTimeout>;
    let parsed: { version: number; result: ReturnType<typeof parseWithSourceMap> | null } | null = null;

    const update = () => {
      const model = editor.getModel();
      const position = editor.getPosition();
      let path = "";

      if (model && position && model.getValueLength() <= MAX_PATH_TRACKING_LENGTH) {
        const version = model.getVersionId();
        if (parsed?.version !== version) {
          try {
            parsed = { version, result: parseWithSourceMap(model.getValue()) };
          } catch {
            parsed = { version, result: null };
          }
        }
        if (parsed.result) {
          const { data, pointers } = parsed.result;
          path = findPathAtOffset(data, pointers, model.getOffsetAt(position));
        }
      }

      element.textContent = path;
      element.dataset.path = path;
      element.hidden = !path;
    };

    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(update, PATH_UPDATE_DELAY_MS);
    };

    update();
    const subscriptions = [
      editor.onDidChangeCursorPosition(schedule),
      editor.onDidChangeModelContent(schedule),
    ];
    return () => {
      clearTimeout(timer);
      subscriptions.forEach((subscription) => subscription.dispose());
    };
  }, [editor, element]);

  const copy = () => {
    const path = element?.dataset.path;
    if (!element || !path) return;
    navigator.clipboard
      .writeText(path)
      .then(() => {
        element.textContent = "Copied";
        setTimeout(() => {
          element.textContent = element.dataset.path ?? "";
        }, COPIED_FEEDBACK_MS);
      })
      .catch((error) => console.error("Failed to copy path:", error));
  };

  return (
    <button
      ref={setElement}
      type="button"
      hidden
      onClick={copy}
      className="min-w-0 truncate font-mono text-secondary hover:text-main"
      title="Copy path at cursor"
      data-testid="json-cursor-path"
    />
  );
};

/** Size and depth at a glance; the full statistics open on demand. */
const InsightsPopover: React.FC<{ content: string; addTab: (tab: Tab) => void }> = ({
  content,
  addTab,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const settledContent = useDebounce(content, 400);

  const summary = useMemo(() => {
    try {
      const { objectSizeKB, maxDepth } = analyzeJson(settledContent).overallStats;
      const size = objectSizeKB >= 1024 ? `${(objectSizeKB / 1024).toFixed(1)} MB` : `${objectSizeKB.toFixed(1)} KB`;
      return `${size} · depth ${maxDepth}`;
    } catch {
      return null;
    }
  }, [settledContent]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div ref={containerRef} className="relative ml-auto flex-shrink-0">
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center gap-1 px-1 rounded hover:text-main hover:bg-element-hover ${isOpen ? "text-info" : "text-muted"}`}
        title="Show insights"
        aria-expanded={isOpen}
      >
        <BarChart3 size={12} />
        <span>{summary ?? "Insights"}</span>
      </button>
      {isOpen && (
        <div
          className="absolute bottom-full right-0 mb-1 w-72 max-h-[60vh] overflow-y-auto custom-scrollbar bg-surface border border-base rounded-lg shadow-xl z-40"
          data-testid="json-insights"
        >
          <Insights content={settledContent} addTab={addTab} />
        </div>
      )}
    </div>
  );
};

interface FooterProps {
  editor: monaco.editor.IStandaloneCodeEditor | null;
  content: string;
  isValid: boolean;
  validationError: string | null;
  onFix: () => void;
  addTab: (tab: Tab) => void;
}

export const Footer: React.FC<FooterProps> = ({
  editor,
  content,
  isValid,
  validationError,
  onFix,
  addTab,
}) => (
  <div className="flex items-center gap-2 h-7 px-2 flex-shrink-0 border-t border-base bg-surface-secondary text-xs">
    {isValid ? (
      <>
        <CursorPath editor={editor} />
        <InsightsPopover content={content} addTab={addTab} />
      </>
    ) : (
      <>
        <XCircle size={14} className="text-danger flex-shrink-0" />
        <span className="min-w-0 truncate text-danger" title={validationError ?? undefined}>
          {validationError ?? "Invalid JSON"}
        </span>
        <button
          type="button"
          onClick={onFix}
          className="flex items-center gap-1 px-2 rounded flex-shrink-0 text-info hover:bg-element-hover"
          title="Auto-fix common JSON errors"
        >
          <Sparkles size={12} />
          Fix
        </button>
      </>
    )}
  </div>
);
