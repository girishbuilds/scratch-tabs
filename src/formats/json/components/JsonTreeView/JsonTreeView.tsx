import React, {
  useState,
  useCallback,
  useMemo,
  useRef,
  useEffect,
} from "react";
import {
  ChevronRight,
  ChevronDown,
  Copy,
  Search,
  ChevronsUp,
  ChevronsDown,
  Route,
  ExternalLink,
  Settings,
} from "lucide-react";
import { FixedSizeList as List, ListChildComponentProps } from "react-window";
import { useDebounce } from "../../../../hooks/useDebounce";
import { useRootStore } from "../../../../stores";
import { useWorkspaceStore } from "../../../../stores/workspaceStore";
import { useSplitViewStore } from "../../../../stores/splitViewStore";
import { detectFormat } from "../../../../formats";
import { useNavigatorStore } from "../../stores/useNavigatorStore";
import { useFieldSuggestions, FieldSuggestion } from "../../hooks/useFieldSuggestions";

// --- Interfaces ---
export interface JsonNodeData {
  key: string | number;
  value: any;
  type: "object" | "array" | "string" | "number" | "boolean" | "null";
  depth: number;
  path: string;
  childCount?: number;
}

interface VisibleJsonNode extends JsonNodeData {
  isExpanded: boolean;
  isExpandable: boolean;
}

interface JsonTreeViewProps {
  jsonString: string;
  onNodeSelect?: (path: string) => void;
  /** Called when a path typed into the search box resolves to a node. */
  onPathResolved?: (path: string) => void;
  tabId: string;
  /** Inside the smart view, whose footer already reports the path and parse errors. */
  embedded?: boolean;
}

type SearchExpansion = "matched" | "children";

// --- Helper Functions ---

export const buildTree = (
  key: string | number,
  value: any,
  depth: number,
  path: string,
): JsonNodeData => {
  const node: JsonNodeData = {
    key,
    value,
    depth,
    path,
    type: Array.isArray(value)
      ? "array"
      : value === null
        ? "null"
        : typeof value === "object"
          ? "object"
          : (typeof value as any),
  };
  if (node.type === "object" || node.type === "array") {
    node.childCount = Object.keys(value).length;
  }
  return node;
};

const buildVisibleNodes = (
  nodeData: JsonNodeData,
  expandedPaths: Set<string>,
  visibleNodesList: VisibleJsonNode[],
): void => {
  const isExpandable = nodeData.type === "object" || nodeData.type === "array";
  const isExpanded = isExpandable && expandedPaths.has(nodeData.path);
  visibleNodesList.push({ ...nodeData, isExpanded, isExpandable });

  if (isExpandable && isExpanded && nodeData.value) {
    Object.entries(nodeData.value).forEach(([key, value]) => {
      const childKey = nodeData.type === "array" ? parseInt(key, 10) : key;
      const childPath = nodeData.path
        ? nodeData.type === "array"
          ? `${nodeData.path}[${childKey}]`
          : `${nodeData.path}.${childKey}`
        : nodeData.type === "array"
          ? `[${childKey}]`
          : String(childKey);
      buildVisibleNodes(
        buildTree(childKey, value, nodeData.depth + 1, childPath),
        expandedPaths,
        visibleNodesList,
      );
    });
  }
};

const getAllExpandablePaths = (
  nodeData: JsonNodeData,
  paths: Set<string>,
): void => {
  if (nodeData.type === "object" || nodeData.type === "array") {
    paths.add(nodeData.path);
    if (nodeData.value) {
      Object.entries(nodeData.value).forEach(([key, value]) => {
        const childKey = nodeData.type === "array" ? parseInt(key, 10) : key;
        const childPath = nodeData.path
          ? nodeData.type === "array"
            ? `${nodeData.path}[${childKey}]`
            : `${nodeData.path}.${childKey}`
          : nodeData.type === "array"
            ? `[${childKey}]`
            : String(childKey);
        getAllExpandablePaths(
          buildTree(childKey, value, nodeData.depth + 1, childPath),
          paths,
        );
      });
    }
  }
};

// Basic path evaluator
const evaluateJsonPath = (
  data: any,
  path: string,
): { value: any } | { error: string } => {
  if (!path.trim()) return { value: data };
  try {
    let current: any = data;
    const parts = path.match(/[^.[\]]+/g) || [];
    for (const part of parts) {
      if (current === null || typeof current !== "object")
        return {
          error: `Cannot access property "${part}" on non-object/array value.`,
        };
      const index = parseInt(part, 10);
      if (Array.isArray(current) && !isNaN(index)) {
        if (index >= 0 && index < current.length) current = current[index];
        else
          return {
            error: `Index ${index} out of bounds for path segment "${part}".`,
          };
      } else if (typeof current === "object" && part in current) {
        current = current[part];
      } else {
        return { error: `Path segment "${part}" not found or invalid.` };
      }
    }
    return { value: current };
  } catch (err: any) {
    return { error: err.message || "Invalid path or error during evaluation." };
  }
};

// A term is treated as a path only when it has path punctuation. It falls back to
// a key/value search when it does not resolve, so values like emails stay findable.
const resolvePathTerm = (
  data: any,
  term: string,
): { path: string } | { error: string } | null => {
  if (!/[.[]/.test(term)) return null;
  const result = evaluateJsonPath(data, term);
  if ("error" in result) return result;

  let current: any = data;
  let path = "";
  for (const part of term.match(/[^.[\]]+/g) || []) {
    if (Array.isArray(current)) {
      path += `[${part}]`;
      current = current[parseInt(part, 10)];
    } else {
      path += path ? `.${part}` : part;
      current = current[part];
    }
  }
  return path ? { path } : null;
};

// New helper to get ancestor paths
const getAncestorPaths = (path: string): Set<string> => {
  const ancestors = new Set<string>([""]); // Include root
  if (!path) return ancestors;

  // Improved splitting for paths like a.b[0].c
  const segments = path.match(/[^.[\]]+/g) || [];
  let currentPath = "";
  for (let i = 0; i < segments.length; i++) {
    const part = segments[i];
    const isArrayIndex = /^\d+$/.test(part);
    if (i === 0 && !isArrayIndex) {
      currentPath = part;
    } else if (isArrayIndex) {
      currentPath = currentPath ? `${currentPath}[${part}]` : `[${part}]`;
    } else {
      currentPath = currentPath ? `${currentPath}.${part}` : part;
    }
    // Add ancestor path *before* the final segment
    if (i < segments.length - 1) {
      ancestors.add(currentPath);
    }
  }
  return ancestors;
};

// Helper to find all matching nodes in the entire tree structure (not just visible ones)
// Returns only the actual matched nodes, NOT their ancestors
const findDirectMatches = (
  nodeData: JsonNodeData,
  searchTerm: string,
  matchedPaths: Set<string>,
): void => {
  // Early exit for empty search terms to avoid matching everything
  if (!searchTerm.trim()) {
    return;
  }
  
  const lowerSearchTerm = searchTerm.toLowerCase();
  const keyMatch = String(nodeData.key).toLowerCase().includes(lowerSearchTerm);
  const valueMatch =
    nodeData.type !== "object" &&
    nodeData.type !== "array" &&
    String(nodeData.value).toLowerCase().includes(lowerSearchTerm);

  if (keyMatch || valueMatch) {
    // Add only this node to the matched paths (not ancestors)
    matchedPaths.add(nodeData.path);
  }

  // Recursively search in children regardless of expansion state
  if (
    (nodeData.type === "object" || nodeData.type === "array") &&
    nodeData.value
  ) {
    Object.entries(nodeData.value).forEach(([key, value]) => {
      const childKey = nodeData.type === "array" ? parseInt(key, 10) : key;
      const childPath = nodeData.path
        ? nodeData.type === "array"
          ? `${nodeData.path}[${childKey}]`
          : `${nodeData.path}.${childKey}`
        : nodeData.type === "array"
          ? `[${childKey}]`
          : String(childKey);
      const childNode = buildTree(
        childKey,
        value,
        nodeData.depth + 1,
        childPath,
      );
      findDirectMatches(childNode, searchTerm, matchedPaths);
    });
  }
};

// Helper to find all paths that should be visible (matches + ancestors + optionally children)
const findAllVisiblePaths = (
  nodeData: JsonNodeData,
  searchTerm: string,
  searchExpansion: "matched" | "children",
): Set<string> => {
  // First find direct matches
  const directMatches = new Set<string>();
  findDirectMatches(nodeData, searchTerm, directMatches);
  
  // Start with all direct matches
  const pathsToShow = new Set<string>();
  
  // Add ancestors of all matches (so we can navigate to them)
  directMatches.forEach(matchPath => {
    const ancestors = getAncestorPaths(matchPath);
    ancestors.forEach(ancestorPath => pathsToShow.add(ancestorPath));
    pathsToShow.add(matchPath);
  });
  
  // If expansion mode is "children", also include children of direct matches only
  if (searchExpansion === "children") {
    directMatches.forEach(matchPath => {
      // Find the node data for this matched path and add its children
      const addChildrenOfPath = (currentNode: JsonNodeData, targetPath: string): void => {
        if (currentNode.path === targetPath) {
          // Found the target node, add all its children
          const childPaths = new Set<string>();
          findAllChildrenPaths(currentNode, childPaths);
          childPaths.forEach(childPath => pathsToShow.add(childPath));
          return;
        }
        
        // Continue searching in children
        if (
          (currentNode.type === "object" || currentNode.type === "array") &&
          currentNode.value
        ) {
          Object.entries(currentNode.value).forEach(([key, value]) => {
            const childKey = currentNode.type === "array" ? parseInt(key, 10) : key;
            const childPath = currentNode.path
              ? currentNode.type === "array"
                ? `${currentNode.path}[${childKey}]`
                : `${currentNode.path}.${childKey}`
              : currentNode.type === "array"
                ? `[${childKey}]`
                : String(childKey);
            const childNode = buildTree(childKey, value, currentNode.depth + 1, childPath);
            addChildrenOfPath(childNode, targetPath);
          });
        }
      };
      
      addChildrenOfPath(nodeData, matchPath);
    });
  }
  
  return pathsToShow;
};

// Helper to find all children of a node (for search expansion)
const findAllChildrenPaths = (
  nodeData: JsonNodeData,
  childPaths: Set<string>,
): void => {
  if (
    (nodeData.type === "object" || nodeData.type === "array") &&
    nodeData.value
  ) {
    Object.entries(nodeData.value).forEach(([key, value]) => {
      const childKey = nodeData.type === "array" ? parseInt(key, 10) : key;
      const childPath = nodeData.path
        ? nodeData.type === "array"
          ? `${nodeData.path}[${childKey}]`
          : `${nodeData.path}.${childKey}`
        : nodeData.type === "array"
          ? `[${childKey}]`
          : String(childKey);
      
      childPaths.add(childPath);
      
      // Recursively find all descendants
      const childNode = buildTree(childKey, value, nodeData.depth + 1, childPath);
      findAllChildrenPaths(childNode, childPaths);
    });
  }
};

// --- Main Component ---

const JsonTreeView: React.FC<JsonTreeViewProps> = ({ jsonString, onNodeSelect, onPathResolved, tabId, embedded = false }) => {
  // Get persistent state from store using selector to avoid unnecessary re-renders
  const navigatorState = useNavigatorStore(state => state.getStateForTab(tabId));

  // Persistent state (stored in Zustand)
  const searchExpansion = navigatorState.searchExpansion;
  const inputValue = navigatorState.inputValue;
  const showSettings = navigatorState.showSettings;
  const selectedPath = navigatorState.selectedPath;

  // Memoize the Set conversion to prevent infinite re-renders
  const expandedPaths = useMemo(() => new Set(navigatorState.expandedPaths), [navigatorState.expandedPaths]);

  // Update functions for persistent state - get them directly from store without subscription
  const setSearchExpansion = useCallback((expansion: SearchExpansion) => useNavigatorStore.getState().setSearchExpansion(tabId, expansion), [tabId]);
  const setInputValue = useCallback((value: string) => useNavigatorStore.getState().setInputValue(tabId, value), [tabId]);
  const setShowSettings = useCallback((show: boolean) => useNavigatorStore.getState().setShowSettings(tabId, show), [tabId]);
  const setSelectedPath = useCallback((path: string) => useNavigatorStore.getState().setSelectedPath(tabId, path), [tabId]);
  const setExpandedPaths = useCallback((paths: Set<string>) => useNavigatorStore.getState().setExpandedPaths(tabId, Array.from(paths)), [tabId]);

  const debouncedInputValue = useDebounce(inputValue, 300); // Debounce input value

  // Local transient state (not persisted)
  const [parseError, setParseError] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);
  const listRef = useRef<List>(null);
  const [openedItemId, setOpenedItemId] = useState<string | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [highlightedSuggestion, setHighlightedSuggestion] = useState(0);

  const { addBackgroundTab } = useRootStore();
  const { activeWorkspaceId } = useWorkspaceStore();
  const { splitView } = useSplitViewStore();
  const containerRef = useRef<HTMLDivElement>(null);
  const [listArea, setListArea] = useState<HTMLDivElement | null>(null);
  const [listHeight, setListHeight] = useState(500);
  // Only a search the user typed should move the editor, not one restored on mount.
  const hasUserSearched = useRef(false);

  // Size the virtualized list to the space left for it
  useEffect(() => {
    if (!listArea) return;

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setListHeight(entry.contentRect.height);
      }
    });

    resizeObserver.observe(listArea);
    return () => resizeObserver.disconnect();
  }, [listArea]);

  // Memoize parsed JSON
  const parsedJson = useMemo(() => {
    setParseError(null); // Clear previous parse errors
    if (!jsonString || !jsonString.trim()) return null; // Treat empty/whitespace string as null
    try {
      const parsed = JSON.parse(jsonString);
      // Treat null as empty data
      return parsed === null ? null : parsed;
    } catch (e: any) {
      setParseError(`Invalid JSON: ${e.message}`);
      return null;
    }
  }, [jsonString]);

  // Memoize root node structure
  const rootNodeData = useMemo<JsonNodeData | null>(() => {
    if (parseError || parsedJson === null) return null;
    try {
      return buildTree("", parsedJson, 0, "");
    } catch (e: any) {
      setParseError(`Error building tree: ${e.message}`);
      return null;
    }
  }, [parsedJson, parseError]);

  // Suggestions: matching field names, plus full paths once a field is
  // confidently matched or a path prefix is typed.
  const allSuggestions = useFieldSuggestions(rootNodeData, inputValue);
  // Offering the path that is already typed would only cover its own result
  const fieldSuggestions = useMemo(
    () => allSuggestions.filter((s) => s.kind !== "path" || s.path !== inputValue.trim()),
    [allSuggestions, inputValue],
  );

  useEffect(() => {
    setHighlightedSuggestion(0);
  }, [fieldSuggestions]);

  useEffect(() => {
    if (!inputValue.trim() || fieldSuggestions.length === 0) {
      setSuggestionsOpen(false);
    }
  }, [inputValue, fieldSuggestions.length]);

  const applySuggestion = useCallback(
    (suggestion: FieldSuggestion) => {
      hasUserSearched.current = true;
      setInputValue(
        suggestion.kind === "key"
          ? (suggestion.matchedKey ?? suggestion.label)
          : suggestion.path,
      );
      setSuggestionsOpen(false);
    },
    [setInputValue],
  );

  const handleSearchKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (!suggestionsOpen || fieldSuggestions.length === 0) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightedSuggestion((i) => (i + 1) % fieldSuggestions.length);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightedSuggestion((i) => (i - 1 + fieldSuggestions.length) % fieldSuggestions.length);
      } else if (e.key === "Enter") {
        e.preventDefault();
        applySuggestion(fieldSuggestions[highlightedSuggestion]);
      } else if (e.key === "Escape") {
        setSuggestionsOpen(false);
      }
    },
    [suggestionsOpen, fieldSuggestions, highlightedSuggestion, applySuggestion],
  );

  // Memoize visible nodes based on expansion
  const visibleNodes = useMemo<VisibleJsonNode[]>(() => {
    if (!rootNodeData) return [];
    const visibleNodesList: VisibleJsonNode[] = [];
    buildVisibleNodes(rootNodeData, expandedPaths, visibleNodesList);
    return visibleNodesList.slice(1); // Exclude conceptual root
  }, [rootNodeData, expandedPaths]);

  const searchTerm = debouncedInputValue.trim();

  const pathTerm = useMemo(
    () => (searchTerm && parsedJson ? resolvePathTerm(parsedJson, searchTerm) : null),
    [searchTerm, parsedJson],
  );
  const resolvedPath = pathTerm && "path" in pathTerm ? pathTerm.path : null;

  // Matches and their ancestors, for a key/value search
  const matchedPaths = useMemo(
    () =>
      searchTerm && !resolvedPath && rootNodeData
        ? findAllVisiblePaths(rootNodeData, searchTerm, searchExpansion)
        : null,
    [searchTerm, resolvedPath, rootNodeData, searchExpansion],
  );

  const pathError =
    pathTerm && "error" in pathTerm && !matchedPaths?.size ? pathTerm.error : null;

  const filteredNodes = useMemo<VisibleJsonNode[]>(() => {
    if (resolvedPath) {
      const pathsToShow = new Set([...getAncestorPaths(resolvedPath), resolvedPath]);
      return visibleNodes.filter((node) => pathsToShow.has(node.path));
    }
    // A half-typed path keeps the whole tree on screen
    if (!matchedPaths || pathError) return visibleNodes;
    return visibleNodes.filter((node) => matchedPaths.has(node.path));
  }, [visibleNodes, resolvedPath, matchedPaths, pathError]);

  // --- Reveal a resolved path ---
  useEffect(() => {
    if (!resolvedPath) return;
    const currentPaths = useNavigatorStore.getState().getStateForTab(tabId).expandedPaths;
    setExpandedPaths(new Set([...currentPaths, ...getAncestorPaths(resolvedPath)]));
    setSelectedPath(resolvedPath);
    if (hasUserSearched.current) onPathResolved?.(resolvedPath);
  }, [resolvedPath, setExpandedPaths, setSelectedPath, onPathResolved, tabId]);

  useEffect(() => {
    if (!resolvedPath) return;
    const targetIndex = filteredNodes.findIndex((node) => node.path === resolvedPath);
    if (targetIndex !== -1) listRef.current?.scrollToItem(targetIndex, "smart");
  }, [filteredNodes, resolvedPath]);

  // --- Effect for Auto-expanding matched nodes in key/value search ---
  useEffect(() => {
    // Reset expansion to just what the search needs (plus the root)
    if (matchedPaths?.size) setExpandedPaths(new Set(['', ...matchedPaths]));
  }, [matchedPaths, setExpandedPaths]);

  // --- Callbacks ---

  const toggleNode = useCallback((path: string) => {
    const next = new Set(expandedPaths);
    if (next.has(path)) next.delete(path);
    else next.add(path);
    setExpandedPaths(next);
  }, [expandedPaths, setExpandedPaths]);

  const toggleAllNodes = useCallback(
    (expand: boolean) => {
      if (!rootNodeData) return;
      if (expand) {
        const allPaths = new Set<string>([""]);
        getAllExpandablePaths(rootNodeData, allPaths);
        setExpandedPaths(allPaths);
      } else {
        setExpandedPaths(new Set([""]));
      }
    },
    [rootNodeData],
  );

  const copyToClipboard = useCallback(
    async (
      text: string | number | boolean | null | undefined | object,
      type: "key" | "value" | "path",
    ) => {
      let stringToCopy: string;
      if (text === null || text === undefined) {
        stringToCopy = String(text);
      } else if (typeof text === "object") {
        stringToCopy = JSON.stringify(text, null, 2);
      } else {
        stringToCopy = String(text);
      }
      try {
        await navigator.clipboard.writeText(stringToCopy);
      } catch (err) {
        console.error(`Failed to copy ${type}:`, err);
        setCopyStatus(`Error copying ${type}`); // Show error in footer
      }
    },
    [],
  );

  const copyAllVisiblePaths = useCallback(async () => {
    const paths = filteredNodes
      .map((node) => node.path)
      .filter((path) => path !== ""); // Exclude root path
    if (paths.length === 0) {
      setCopyStatus("No paths to copy");
      return;
    }

    const pathsText = paths.join("\n");
    try {
      await navigator.clipboard.writeText(pathsText);
      setCopyStatus(
        `Copied ${paths.length} path${paths.length !== 1 ? "s" : ""} to clipboard`,
      );
    } catch (err) {
      console.error("Failed to copy paths:", err);
      setCopyStatus("Error copying paths");
    }
  }, [filteredNodes]);

  const handleOpenInNewTab = useCallback(
    (value: any, path: string) => {
      setOpenedItemId(path);

      // Determine pane side via ancestor data attribute
      const paneElem = containerRef.current?.closest("[data-editor-pane-side]");
      const sideAttr = paneElem?.getAttribute("data-editor-pane-side");
      const isRightSideLocal = splitView?.isSplit && sideAttr === "right";

      let content: string;
      if (typeof value === "object" && value !== null) {
        content = JSON.stringify(value, null, 2);
      } else {
        content = String(value);
      }

      const newTabId = crypto.randomUUID();
      const language = detectFormat(content);
      const title = path ? `JSON: ${path}` : "JSON Value";

      addBackgroundTab(
        {
          id: newTabId,
          title,
          content,
          language,
          languageLocked: language !== "plaintext",
          cursorPosition: { lineNumber: 1, column: 1 },
          dateCreated: Date.now(),
          lastModified: Date.now(),
          workspaceId: activeWorkspaceId || "",
        },
        isRightSideLocal,
      );

      setTimeout(() => setOpenedItemId(null), 1500);
    },
    [addBackgroundTab, splitView.isSplit, activeWorkspaceId],
  );

  const handleInputChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    hasUserSearched.current = true;
    setInputValue(e.target.value);
    setCopyStatus(null);
    setSuggestionsOpen(!!e.target.value.trim());
  }, [setInputValue]);

  const handleSearchFocus = useCallback(() => {
    if (inputValue.trim()) {
      setSuggestionsOpen(true);
    }
  }, [inputValue]);

  // --- Rendering ---

  const NodeRenderer = useCallback(
    ({ index, style }: ListChildComponentProps) => {
      const node = filteredNodes[index];
      if (!node) return <div style={style}></div>;
      const indent = (node.depth - 1) * 16;
      const isSelected = selectedPath === node.path;
      let valueDisplay: React.ReactNode;
      const valueStringForCopy: any = node.value; // Use raw value for copy

      switch (node.type) {
        case "string":
          valueDisplay = <span className="text-success">"{node.value}"</span>;
          break;
        case "number":
          valueDisplay = <span className="text-warning">{node.value}</span>;
          break;
        case "boolean":
          valueDisplay = (
            <span className="text-info">{String(node.value)}</span>
          );
          break;
        case "null":
          valueDisplay = <span className="text-muted italic">null</span>;
          break;
        case "object":
          valueDisplay = (
            <span className="text-secondary">{`{...} (${node.childCount ?? 0})`}</span>
          );
          break;
        case "array":
          valueDisplay = (
            <span className="text-secondary">{`[...] (${node.childCount ?? 0})`}</span>
          );
          break;
        default:
          valueDisplay = <span className="text-danger">Unknown</span>;
      }
      const displayKey = node.key;

      return (
        <div
          style={{ ...style, paddingLeft: `${indent}px`, minWidth: '100%', width: 'max-content' }}
          className={`flex items-center py-0.5 px-2 group cursor-pointer text-xs ${isSelected ? "bg-element-active" : "hover:bg-element-hover"}`}
          data-testid={`json-node-${node.path}`}
          onClick={() => {
            setSelectedPath(node.path);
            if (onNodeSelect) {
              onNodeSelect(node.path);
            }
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") toggleNode(node.path);
          }}
        >
          <div className="w-5 flex-shrink-0 flex items-center justify-center">
            {node.isExpandable ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  toggleNode(node.path);
                }}
                className="text-secondary hover:text-main"
                aria-label={node.isExpanded ? "Collapse" : "Expand"}
              >
                {node.isExpanded ? (
                  <ChevronDown size={14} />
                ) : (
                  <ChevronRight size={14} />
                )}
              </button>
            ) : null}
          </div>
          <span
            className="text-info mr-1 whitespace-nowrap flex-shrink-0"
            title={`${node.path} (key: ${String(displayKey)})`}
            data-testid={`json-node-key-${node.path}`}
          >
            {typeof displayKey === "string" ? `"${displayKey}"` : displayKey}:
          </span>
          <span
            className="ml-1 whitespace-nowrap"
            title={typeof node.value === "string" ? node.value : undefined}
          >
            {valueDisplay}
          </span>
          {/* Sticky, so long or deeply nested rows never push the actions out of view */}
          <div
            className={`sticky right-0 ml-2 flex items-center space-x-1 px-1 rounded flex-shrink-0 ${isSelected ? "bg-element-active opacity-100" : "bg-element-hover opacity-0 group-hover:opacity-100"} transition-opacity`}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                copyToClipboard(node.path, "path");
              }}
              className="p-0.5 text-secondary hover:text-info hover:bg-element-hover rounded"
              title={`Copy Path: ${node.path}`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path>
                <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path>
              </svg>
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                copyToClipboard(valueStringForCopy, "value");
              }}
              className="p-0.5 text-secondary hover:text-success hover:bg-element-hover rounded"
              title="Copy Value"
            >
              <Copy size={14} />
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleOpenInNewTab(valueStringForCopy, node.path);
              }}
              className={`p-0.5 rounded transition-colors ${openedItemId === node.path ? "text-success" : "text-secondary hover:text-info hover:bg-element-hover"}`}
              title="Open in New Tab"
            >
              {openedItemId === node.path ? (
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 6L9 17l-5-5" />
                </svg>
              ) : (
                <ExternalLink size={14} />
              )}
            </button>
          </div>
        </div>
      );
    },
    [
      filteredNodes,
      selectedPath,
      toggleNode,
      copyToClipboard,
      handleOpenInNewTab,
      openedItemId,
    ],
  ); // Keep dependencies minimal

  if (parseError && embedded) {
    return (
      <div className="h-full p-3 text-xs text-muted bg-surface">
        The tree appears once the JSON is valid.
      </div>
    );
  }

  if (parseError) {
    return (
      <div className="flex flex-col h-full bg-surface text-main p-4">
        <h3 className="text-danger font-semibold mb-2">Error Parsing JSON</h3>
        <pre className="text-danger text-sm bg-danger-subtle p-2 rounded whitespace-pre-wrap break-words">
          {parseError}
        </pre>
      </div>
    );
  }

  if (!rootNodeData) {
    return (
      <div className="flex flex-col h-full bg-surface text-secondary p-4 items-center justify-center">
        Empty or invalid JSON data
      </div>
    );
  }

  const status = copyStatus
    ? { text: copyStatus, isError: copyStatus.startsWith("Error") }
    : pathError
      ? { text: pathError, isError: true }
      : resolvedPath
        ? { text: `Found: ${resolvedPath}`, isError: false }
        : null;

  return (
    <div
      ref={containerRef}
      data-testid="json-tree-view"
      className="flex flex-col h-full bg-surface text-main overflow-hidden"
    >
      {/* Header */}
      <div className="flex-none border-b border-base">
        {/* Search Input Row */}
        <div className="flex items-center p-1.5 gap-1">
          {/* Combined Input */}
          <div className="flex-1 min-w-0 flex items-center relative">
            <Search
              className="absolute left-2 top-1/2 -translate-y-1/2 text-muted"
              size={14}
              pointerEvents="none"
            />
            <input
              type="text"
              value={inputValue}
              onChange={handleInputChange}
              onFocus={handleSearchFocus}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search or path"
              title="Search keys and values, or type a path"
              className="bg-element text-main border border-base pl-7 pr-2 py-1 rounded focus:outline-none focus:border-focus w-full text-xs text-ellipsis placeholder:text-muted"
              aria-label="Search JSON Tree"
              role="combobox"
              aria-expanded={suggestionsOpen && fieldSuggestions.length > 0}
              aria-controls="json-search-suggestions"
              aria-autocomplete="list"
              aria-activedescendant={
                suggestionsOpen && fieldSuggestions.length > 0
                  ? `json-search-suggestion-${highlightedSuggestion}`
                  : undefined
              }
            />

            {suggestionsOpen && fieldSuggestions.length > 0 && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setSuggestionsOpen(false)}
                />
                <div
                  id="json-search-suggestions"
                  data-testid="json-search-suggestions"
                  role="listbox"
                  className="absolute top-full left-0 mt-1 w-full bg-surface border border-base rounded-lg shadow-xl z-40 max-h-64 overflow-auto text-xs"
                >
                  {fieldSuggestions.some((s) => s.kind === "key") && (
                    <div className="px-2 pt-2 pb-1 text-secondary font-semibold uppercase tracking-wide text-[10px]">
                      Matching fields
                    </div>
                  )}
                  {fieldSuggestions.map((suggestion, index) => (
                    <React.Fragment key={`${suggestion.kind}-${suggestion.path}`}>
                      {suggestion.kind === "path" &&
                        (index === 0 || fieldSuggestions[index - 1].kind === "key") && (
                          <div className="px-2 pt-2 pb-1 text-secondary font-semibold uppercase tracking-wide text-[10px] border-t border-base">
                            Suggested paths
                          </div>
                        )}
                      <div
                        id={`json-search-suggestion-${index}`}
                        data-testid={`json-search-suggestion-${suggestion.kind}-${suggestion.path}`}
                        role="option"
                        aria-selected={index === highlightedSuggestion}
                        onMouseDown={(e) => {
                          e.preventDefault(); // keep focus on input so blur doesn't beat the click
                          applySuggestion(suggestion);
                        }}
                        onMouseEnter={() => setHighlightedSuggestion(index)}
                        className={`px-2 py-1 cursor-pointer truncate flex items-center gap-1.5 ${
                          index === highlightedSuggestion
                            ? "bg-element-active text-info"
                            : "text-main hover:bg-element-hover"
                        }`}
                        title={suggestion.label}
                      >
                        {suggestion.kind === "path" && (
                          <Route size={12} className="flex-shrink-0 text-secondary" />
                        )}
                        <span className="truncate">{suggestion.label}</span>
                      </div>
                    </React.Fragment>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Control Buttons */}
          <div className="flex items-center relative">
            <button
              onClick={() => setShowSettings(!showSettings)}
              className={`p-1 rounded transition-colors ${
                showSettings
                  ? "text-info bg-element-active"
                  : "text-secondary hover:text-main hover:bg-element-hover"
              }`}
              title="Search Settings"
            >
              <Settings size={14} />
            </button>
            <button
              onClick={() => toggleAllNodes(true)}
              className="p-1 text-secondary hover:text-main hover:bg-element-hover rounded"
              title="Expand All"
            >
              <ChevronsDown size={14} />
            </button>
            <button
              onClick={() => toggleAllNodes(false)}
              className="p-1 text-secondary hover:text-main hover:bg-element-hover rounded"
              title="Collapse All"
            >
              <ChevronsUp size={14} />
            </button>
            <button
              onClick={copyAllVisiblePaths}
              className="p-1 text-secondary hover:text-main hover:bg-element-hover rounded"
              title="Copy All Visible Paths"
            >
              <Copy size={14} />
            </button>

            {/* Settings Panel */}
            {showSettings && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowSettings(false)}
                />
                <div className="absolute top-full right-12 mt-1 bg-surface border border-base rounded-lg shadow-xl z-40 min-w-[200px] p-3">
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-secondary mb-2">
                        Show Results
                      </label>
                      <div className="flex gap-2">
                        {([["matched", "Matched"], ["children", "Contents"]] as const).map(([value, label]) => (
                          <button
                            key={value}
                            onClick={() => setSearchExpansion(value)}
                            className={`flex-1 px-3 py-1 text-xs rounded transition-colors ${
                              searchExpansion === value
                                ? "bg-element-active text-info border border-focus"
                                : "bg-element text-secondary border border-base hover:bg-element-hover"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Tree View Area */}
      <div ref={setListArea} className="flex-1 min-h-0 overflow-hidden">
        <List
          className="custom-scrollbar"
          ref={listRef}
          height={listHeight}
          itemCount={filteredNodes.length}
          itemSize={26}
          width="100%"
          itemKey={(index) => filteredNodes[index]?.path ?? index}
        >
          {NodeRenderer}
        </List>
      </div>

      {/* Footer: Status or Selected Path */}
      {(!embedded || status) && (
        <div className="flex-none p-1.5 border-t border-base text-secondary text-xs bg-surface-highlight truncate flex items-center justify-between min-h-[28px]">
          {/* Display search status/error OR selected path */}
          <span
            className={`truncate ${status ? (status.isError ? "text-danger" : "text-success") : ""}`}
          >
            {status?.text || (
              <>
                <span className="font-semibold">Selected Path:</span>{" "}
                {selectedPath || "none"}
              </>
            )}
          </span>
          {/* Show copy button only when a path is selected and no status is shown */}
          {selectedPath && !status && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                copyToClipboard(selectedPath, "path");
              }}
              className="ml-2 p-0.5 text-muted hover:text-info hover:bg-element-hover rounded inline-flex align-middle flex-shrink-0"
              title={`Copy Path: ${selectedPath}`}
            >
              <Route size={12} />
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default JsonTreeView;
