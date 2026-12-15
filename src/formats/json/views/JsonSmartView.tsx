import React, { useRef, useEffect, useState, useCallback } from "react";
import { Editor } from "@monaco-editor/react";
import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";
import { parse as parseWithSourceMap } from "json-source-map";
import { SmartViewProps } from "../../../views/registry";
import { Toolbar, Indentation } from "./components/Toolbar";
import { Footer } from "./components/Footer";
import { QueryBar, QueryResult } from "./components/QueryPanel";
import { useQueryResult } from "../hooks/useQueryResult";
import JsonTreeView from "../components/JsonTreeView/JsonTreeView";
import { useNavigatorStore } from "../stores/useNavigatorStore";
import { useIsNarrowerThan } from "../../../hooks/useIsNarrowerThan";
import { applyEditToEditor } from "../actions/jsonOperations";
import { autoFixJson, formatFixedJson } from "../actions/jsonAutoFix";
import { validateJson } from "../validation";
import { useJsonModals } from "../hooks/useJsonModals";
import { useRootStore } from "../../../stores";
import { Tab } from "../../../types";
import { useActiveEditorStore } from "../../../stores/activeEditorStore";
import { useDiffModalStore } from "../../../stores/diffModalStore";
import { ContentDiffModal } from "../../../components/ContentDiffModal";
import { useQueryPanelStore } from "../stores/useQueryPanelStore";
import { useThemeStore } from "../../../stores/themeStore";

/**
 * Converts a dot-notation path (e.g., "users[1].name") to a JSON Pointer (e.g., "/users/1/name")
 * JSON Pointers use "/" as separator and are used by json-source-map
 */
const pathToJsonPointer = (path: string): string => {
  if (!path || !path.trim()) return '';

  // Replace array brackets with dots, then split on dots
  // "users[1].name" -> "users.1.name" -> ["users", "1", "name"]
  const normalized = path.trim().replace(/\[/g, '.').replace(/\]/g, '');
  const parts = normalized.split('.').filter(Boolean).map(part => part.trim());

  // Convert to JSON Pointer format: "/users/1/name"
  return '/' + parts.join('/');
};

// Pane widths (px) below which the layout tightens.
const NARROW_WIDTH = 720; // tree slides over the editor instead of docking
const COMPACT_WIDTH = 640; // toolbar drops to icons
const STACKED_WIDTH = 560; // query results move under the source

const resizeHandleClass = "bg-element hover:bg-info transition-colors";

export const JsonSmartView: React.FC<SmartViewProps> = ({
  content,
  onContentChange,
  tabId,
  isActive,
  side,
}) => {
  const { setActiveEditor } = useActiveEditorStore();
  const { isDarkMode } = useThemeStore();
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [editor, setEditor] = useState<monaco.editor.IStandaloneCodeEditor | null>(null);
  const [isValid, setIsValid] = useState(true);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [indentation, setIndentation] = useState<Indentation>(2);
  const [isTreeOverlayOpen, setIsTreeOverlayOpen] = useState(false);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const isNarrow = useIsNarrowerThan(container, NARROW_WIDTH);
  const isCompact = useIsNarrowerThan(container, COMPACT_WIDTH);
  const isVeryNarrow = useIsNarrowerThan(container, STACKED_WIDTH);

  // Initialize JSON modals
  const { renderModal } = useJsonModals();

  // Get diff modal state
  const diffModalState = useDiffModalStore();

  // Get query panel state for this specific tab
  const { getStateForTab, togglePanel, closePanel } = useQueryPanelStore();
  const { isOpen: isQueryOpen, query } = getStateForTab(tabId);
  const queryResult = useQueryResult(content, isQueryOpen ? query : "");

  const isTreeHidden = useNavigatorStore((state) => state.getStateForTab(tabId).isTreeHidden);
  const setTreeHidden = useNavigatorStore((state) => state.setTreeHidden);

  // Get addBackgroundTab function from root store for background tab creation
  const { addBackgroundTab: rootAddBackgroundTab } = useRootStore();

  // Create wrapper to match expected signature for modals (creates background tabs)
  const addTab = useCallback((tab: Tab) => {
    rootAddBackgroundTab(tab, false); // Add to left side by default, in background
  }, [rootAddBackgroundTab]);

  // Validate JSON whenever content changes
  useEffect(() => {
    const validation = validateJson(content);
    setIsValid(validation.isValid);
    setValidationError(validation.error || null);
  }, [content]);

  const handleEditorMount = useCallback(
    (editor: monaco.editor.IStandaloneCodeEditor, monaco: typeof import("monaco-editor/esm/vs/editor/editor.api")) => {
      editorRef.current = editor;
      setEditor(editor);

      if (isActive) {
        setActiveEditor(side, editor);
      }

      editor.onDidFocusEditorWidget(() => {
        setActiveEditor(side, editor);
      });

      // Set initial content WITHOUT triggering change events
      const model = editor.getModel();
      if (model && model.getValue() !== content) {
        model.setValue(content);
      }

      // Listen for content changes
      editor.onDidChangeModelContent(() => {
        const newContent = editor.getValue();
        onContentChange(newContent);
      });
    },
    [content, onContentChange, side, setActiveEditor, isActive],
  );

  // Update editor content when prop changes (but avoid infinite loops)
  useEffect(() => {
    if (editor) {
      const currentValue = editor.getValue();
      if (currentValue !== content) {
        // Use model.setValue to avoid triggering change events
        const model = editor.getModel();
        if (model) {
          model.setValue(content);
        }
      }
    }
  }, [content, editor]);

  // Handle tab activation/deactivation
  useEffect(() => {
    if (editor && isActive) {
      setActiveEditor(side, editor);
    }
  }, [isActive, editor, side, setActiveEditor]);

  /**
   * Navigates to a specific JSON path using structure-aware parsing with json-source-map
   * @param path - JSON path in dot notation (e.g., "data.items[1].name")
   */
  const navigateToPath = useCallback((path: string) => {
    if (!editor || !path.trim()) return;

    const model = editor.getModel();
    if (!model) return;

    try {
      const content = model.getValue();

      // Parse JSON with source map to get exact line/column positions
      const { pointers } = parseWithSourceMap(content);

      // Convert dot notation path to JSON Pointer format
      const jsonPointer = pathToJsonPointer(path);

      // Look up the exact position in the source map
      const location = pointers[jsonPointer];

      if (location && location.key) {
        // Navigate to the key position (property name)
        const targetLine = location.key.line + 1; // Convert 0-indexed to 1-indexed
        const targetColumn = location.key.column + 1;

        // Create selection range from key start to value end
        const range = new monaco.Range(
          targetLine,
          targetColumn,
          location.valueEnd.line + 1,
          location.valueEnd.column + 1
        );

        editor.setPosition({ lineNumber: targetLine, column: targetColumn });
        editor.revealLineInCenter(targetLine);
        editor.setSelection(range);
        // Don't focus editor - let user continue typing in search
      } else {
        // If no key (e.g., root or array item), use value position
        if (location && location.value) {
          const targetLine = location.value.line + 1;
          const targetColumn = location.value.column + 1;

          const range = new monaco.Range(
            targetLine,
            targetColumn,
            location.valueEnd.line + 1,
            location.valueEnd.column + 1
          );

          editor.setPosition({ lineNumber: targetLine, column: targetColumn });
          editor.revealLineInCenter(targetLine);
          editor.setSelection(range);
          // Don't focus editor - let user continue typing in search
        } else {
          console.warn(`Path not found in JSON structure: ${path} (pointer: ${jsonPointer})`);
        }
      }
    } catch (error) {
      console.error("Failed to navigate to path:", error);
      // Silently fail - invalid JSON or parsing error
    }
  }, [editor]);

  // The tree is docked beside the editor when there is room, and slides over it
  // when there isn't. Query results take its place.
  const isTreeDocked = !isNarrow && !isTreeHidden && !isQueryOpen;
  const isTreeOverlay = isNarrow && isTreeOverlayOpen && !isQueryOpen;

  const toggleTree = () => {
    if (isQueryOpen) {
      closePanel(tabId);
      setTreeHidden(tabId, false);
      setIsTreeOverlayOpen(isNarrow);
    } else if (isNarrow) {
      setIsTreeOverlayOpen(!isTreeOverlayOpen);
    } else {
      setTreeHidden(tabId, !isTreeHidden);
    }
  };

  const handleNodeSelect = useCallback((path: string) => {
    navigateToPath(path);
    setIsTreeOverlayOpen(false);
    // Focus editor when clicking from the tree
    editor?.focus();
  }, [navigateToPath, editor]);

  const handleFix = useCallback(() => {
    if (!editor) return;
    const result = autoFixJson(editor.getValue());

    if (!result.success) console.warn("Auto-fix failed:", result.error);
    if (!result.fixedContent) return;

    let fixed = result.fixedContent;
    if (result.success) {
      try {
        fixed = formatFixedJson(fixed, indentation);
      } catch (error) {
        console.error("Failed to format fixed JSON:", error);
      }
    }
    applyEditToEditor(editor, fixed, "auto-fix");
  }, [editor, indentation]);

  const tree = (
    <JsonTreeView
      jsonString={content}
      onNodeSelect={handleNodeSelect}
      // Typing a path moves the editor but keeps focus in the search box
      onPathResolved={navigateToPath}
      tabId={tabId}
      embedded
    />
  );

  return (
    <div
      ref={setContainer}
      className="flex flex-col h-full min-h-0 bg-canvas text-main"
      data-testid="json-smart-view-container"
    >
      <Toolbar
        editor={editor}
        tabId={tabId}
        addTab={addTab}
        indentation={indentation}
        onIndentationChange={setIndentation}
        isTreeOpen={isTreeDocked || isTreeOverlay}
        onToggleTree={toggleTree}
        isQueryOpen={isQueryOpen}
        onToggleQuery={() => togglePanel(tabId)}
        compact={isCompact}
      />

      {isQueryOpen && (
        <QueryBar content={content} result={queryResult} addTab={addTab} tabId={tabId} />
      )}

      <div className="relative flex-1 min-h-0">
        {/* Panels carry ids so that toggling the others never remounts the editor */}
        <PanelGroup direction={isQueryOpen && isVeryNarrow ? "vertical" : "horizontal"}>
          {isTreeDocked && (
            <Panel id="tree" order={1} defaultSize={24} minSize={16} maxSize={45}>
              <div className="h-full border-r border-base">{tree}</div>
            </Panel>
          )}
          {isTreeDocked && (
            <PanelResizeHandle className={`w-1 cursor-col-resize ${resizeHandleClass}`} />
          )}

          <Panel id="editor" order={2} minSize={25}>
            <div className="h-full min-w-0 bg-surface">
              <Editor
                key={`json-editor-${tabId}-${side}`}
                height="100%"
                language="json"
                theme={isDarkMode ? "vs-dark" : "vs"}
                onMount={handleEditorMount}
                options={{
                  minimap: { enabled: false },
                  fontSize: 14,
                  wordWrap: "on",
                  automaticLayout: true,
                  copyWithSyntaxHighlighting: false,
                  scrollBeyondLastLine: true,
                  formatOnPaste: true,
                  formatOnType: true,
                  find: {
                    addExtraSpaceOnTop: false,
                  },
                }}
              />
            </div>
          </Panel>

          {isQueryOpen && (
            <PanelResizeHandle
              className={`${isVeryNarrow ? "h-1 cursor-row-resize" : "w-1 cursor-col-resize"} ${resizeHandleClass}`}
            />
          )}
          {isQueryOpen && (
            <Panel id="result" order={3} defaultSize={50} minSize={25}>
              <QueryResult result={queryResult} />
            </Panel>
          )}
        </PanelGroup>

        {isTreeOverlay && (
          <>
            <div className="absolute inset-0 z-20" onClick={() => setIsTreeOverlayOpen(false)} />
            <aside className="absolute inset-y-0 left-0 z-20 w-72 max-w-[85%] border-r border-base shadow-xl">
              {tree}
            </aside>
          </>
        )}
      </div>

      <Footer
        editor={editor}
        content={content}
        isValid={isValid}
        validationError={validationError}
        onFix={handleFix}
        addTab={addTab}
      />

      {/* Render modals */}
      {renderModal()}

      {/* Render diff modal if open and content-based */}
      {diffModalState.isOpen && diffModalState.leftContent && diffModalState.rightContent && (
        <ContentDiffModal
          leftContent={diffModalState.leftContent}
          rightContent={diffModalState.rightContent}
          leftTitle={diffModalState.leftLabel || "Left"}
          rightTitle={diffModalState.rightLabel || "Right"}
          language="json"
          onClose={(updatedContent) => {
            if (diffModalState.onClose) {
              diffModalState.onClose(updatedContent);
            }
            diffModalState.closeDiffModal();
          }}
        />
      )}
    </div>
  );
};