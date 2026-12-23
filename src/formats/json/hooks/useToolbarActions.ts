import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import { Tab } from "../../../types";
import { useTabsStore } from "../../../stores/tabsStore";
import { useWorkspaceStore } from "../../../stores/workspaceStore";
import { useDiffModalStore } from "../../../stores/diffModalStore";
import { getRecentJsonTabs, isValidJson } from "../../../utils/jsonTabHelpers";
import { contentProcessingService } from "../../../services/contentProcessing";
import {
  applyEditToEditor,
  extractJsonFromContent,
  flattenJson,
  formatJson,
  minifyJson,
  removeComments,
  removeEmptyValues,
  sortJsonKeys,
  stringifyJson,
  unflattenJson,
  unstringifyJsonContent,
} from "../actions/jsonOperations";
import {
  transformToCamelCase,
  transformToKebabCase,
  transformToSnakeCase,
} from "../actions/jsonTransformations";
import { parseExact } from "../../../services/pipeline/exactJson";
import { generateJsonSchema } from "../utils/jsonSchema";
import type { ToolbarMenuSection } from "../views/components/ToolbarMenu";
import { useJsonModals } from "./useJsonModals";

interface UseToolbarActionsOptions {
  editor: monaco.editor.IStandaloneCodeEditor | null;
  tabId: string;
  addTab: (tab: Tab) => void;
  indentation: number;
}

interface GeneratedFile {
  title: string;
  content: string;
  language: string;
}

// Generators are loaded on demand to keep them out of the main bundle.
const CODE_GENERATORS: Record<string, (json: unknown) => Promise<GeneratedFile[]>> = {
  Java: async (json) => {
    const { generateJavaClasses } = await import("../utils/javaGenerator");
    return generateJavaClasses(json as never).map((c) => ({ title: c.className, content: c.code, language: "java" }));
  },
  Python: async (json) => {
    const { generatePythonClasses } = await import("../utils/generatePythonClasses");
    return generatePythonClasses(json as never).map((c) => ({ title: c.className, content: c.code, language: "python" }));
  },
  Go: async (json) => {
    const { generateGoStructs } = await import("../utils/generateGoStructs");
    return generateGoStructs(json as never).map((s) => ({ title: s.structName, content: s.code, language: "go" }));
  },
  "C#": async (json) => {
    const { generateCSharpClasses } = await import("../utils/generateCSharpClasses");
    return generateCSharpClasses(json as never).map((c) => ({ title: c.className, content: c.code, language: "csharp" }));
  },
};

export const useToolbarActions = ({ editor, tabId, addTab, indentation }: UseToolbarActionsOptions) => {
  const {
    openCodeGenerationModal,
    openSchemaValidationModal,
    openExtractDataModal,
    openCsvExportOptionsModal,
    openDocumentationExportModal,
    openStructureComparisonModal,
    openEqualityCheckModal,
  } = useJsonModals();
  const { tabs } = useTabsStore();
  const { activeWorkspaceId } = useWorkspaceStore();
  const { openDiffModalWithContent } = useDiffModalStore();

  /** Runs `action` with the editor's current text, logging instead of throwing. */
  const withContent = async (
    name: string,
    action: (content: string, editor: monaco.editor.IStandaloneCodeEditor) => void | Promise<void>,
  ) => {
    if (!editor) return;
    try {
      await action(editor.getValue(), editor);
    } catch (error) {
      console.error(`${name} failed:`, error);
    }
  };

  const transform = (name: string, transformFn: (content: string) => string) =>
    withContent(name, (content, ed) => applyEditToEditor(ed, transformFn(content), name));

  const format = (spaces: number) => transform("format", (content) => formatJson(content, spaces));

  const showGenerated = (files: GeneratedFile[]) =>
    openCodeGenerationModal(
      files.map((file) => ({ id: crypto.randomUUID(), ...file })),
      addTab,
    );

  const generateTypeScript = () =>
    withContent("generate TypeScript", async (content) => {
      const json = JSON.parse(content);
      const { generateTypeScriptInterfaces, buildTypeScriptTabs } = await import(
        "../utils/generateTypeScriptInterfaces"
      );
      openCodeGenerationModal(buildTypeScriptTabs(generateTypeScriptInterfaces(json)), addTab);
    });

  const generateCode = (language: string) =>
    withContent(`generate ${language}`, async (content) => {
      showGenerated(await CODE_GENERATORS[language](JSON.parse(content)));
    });

  const extractJson = () =>
    withContent("extract-json", (content, ed) => {
      const extracted = extractJsonFromContent(content);
      if (extracted.length === 0) return;
      if (extracted.length === 1) {
        applyEditToEditor(ed, extracted[0], "extract-json");
        return;
      }
      const now = Date.now();
      extracted.forEach((json, index) =>
        addTab({
          id: crypto.randomUUID(),
          title: `Extracted JSON ${index + 1}`,
          content: json,
          language: "json",
          languageLocked: true,
          cursorPosition: { lineNumber: 1, column: 1 },
          dateCreated: now,
          lastModified: now,
          workspaceId: "", // Will be set by the tab system
        }),
      );
    });

  const transformSections: ToolbarMenuSection[] = [
    {
      heading: "Reshape",
      entries: [
        { label: "Minify", onSelect: () => transform("minify", minifyJson) },
        { label: "Sort keys", onSelect: () => transform("sort-keys", (c) => sortJsonKeys(c, indentation)) },
        { label: "Flatten", onSelect: () => transform("flatten", flattenJson) },
        { label: "Unflatten", onSelect: () => transform("unflatten", unflattenJson) },
        { label: "Remove null/empty", onSelect: () => transform("remove-empty", removeEmptyValues) },
        { label: "Remove comments", onSelect: () => transform("remove-comments", removeComments) },
      ],
    },
    {
      heading: "Strings",
      entries: [
        { label: "Stringify", title: "Escape JSON as a string", onSelect: () => transform("stringify", stringifyJson) },
        { label: "Unstringify", title: "Unescape stringified JSON", onSelect: () => transform("unstringify", unstringifyJsonContent) },
        { label: "Extract JSON", onSelect: extractJson },
      ],
    },
    {
      heading: "Key case",
      entries: [
        { label: "Keys to camelCase", onSelect: () => transform("camel-case", transformToCamelCase) },
        { label: "Keys to snake_case", onSelect: () => transform("snake-case", transformToSnakeCase) },
        { label: "Keys to kebab-case", onSelect: () => transform("kebab-case", transformToKebabCase) },
      ],
    },
  ];

  const convertSections: ToolbarMenuSection[] = [
    {
      heading: "Convert to",
      entries: [
        {
          label: "CSV / TSV…",
          onSelect: () =>
            withContent("convert to CSV", (content) => {
              JSON.parse(content);
              openCsvExportOptionsModal(content);
            }),
        },
        {
          label: "YAML",
          onSelect: () =>
            withContent("convert to YAML", async (content) => {
              const json = parseExact(content);
              const { convertToYaml } = await import("../utils/generateYaml");
              showGenerated([{ title: "Converted YAML", content: convertToYaml(json), language: "yaml" }]);
            }),
        },
        {
          label: "XML",
          onSelect: () =>
            withContent("convert to XML", async (content) => {
              const json = parseExact(content);
              const { convertToXml } = await import("../utils/generateXml");
              showGenerated([{ title: "Converted XML", content: convertToXml(json), language: "xml" }]);
            }),
        },
      ],
    },
    {
      heading: "Export",
      entries: [
        {
          label: "Extract values…",
          onSelect: () => withContent("extract values", (content) => openExtractDataModal(content, addTab)),
        },
        {
          label: "Export docs…",
          title: "Export for Documentation (Mask Sensitive Data)",
          onSelect: () => withContent("export docs", (content) => openDocumentationExportModal(content, addTab)),
        },
      ],
    },
  ];

  const generateSections: ToolbarMenuSection[] = [
    {
      heading: "Types",
      entries: [
        { label: "TypeScript", onSelect: generateTypeScript },
        ...Object.keys(CODE_GENERATORS).map((language) => ({
          label: language,
          onSelect: () => generateCode(language),
        })),
      ],
    },
    {
      heading: "Schema",
      entries: [
        {
          label: "Generate JSON Schema",
          onSelect: () =>
            withContent("generate schema", (content) =>
              showGenerated([
                {
                  title: "JSON Schema",
                  content: JSON.stringify(generateJsonSchema(JSON.parse(content)), null, 2),
                  language: "json",
                },
              ]),
            ),
        },
        {
          label: "Validate with schema…",
          onSelect: () => withContent("validate schema", (content) => openSchemaValidationModal(JSON.parse(content))),
        },
      ],
    },
  ];

  const openComparisonDiff = (comparisonContent: string, comparisonTitle: string) => {
    if (!editor) return;
    const currentContent = editor.getValue();
    openDiffModalWithContent(currentContent, comparisonContent, "Current JSON", comparisonTitle, (updated) => {
      if (updated !== undefined && updated !== currentContent) {
        applyEditToEditor(editor, updated, "diff-update");
      }
    });
  };

  const compare = {
    recentJsonTabs: getRecentJsonTabs(tabs, tabId, activeWorkspaceId || ""),
    onCompareWithClipboard: async () => {
      if (!editor) return;
      try {
        const clipboard = await navigator.clipboard.readText();
        if (!isValidJson(clipboard)) {
          console.warn("Clipboard does not contain valid JSON");
          return;
        }
        const { content } = await contentProcessingService.processClipboardForComparison(clipboard, "json");
        openComparisonDiff(content, "Clipboard JSON");
      } catch (error) {
        console.error("Failed to compare with clipboard:", error);
      }
    },
    onCompareWithTab: (compareTabId: string) => {
      const compareTab = tabs.find((t) => t.id === compareTabId);
      if (!compareTab?.content) {
        console.warn("Tab not found or has no content");
        return;
      }
      openComparisonDiff(compareTab.content, compareTab.title);
    },
    onCompareStructure: () => withContent("compare structure", openStructureComparisonModal),
    onEqualityCheck: () => withContent("equality check", (content) => openEqualityCheckModal(content, tabId)),
  };

  return { format, transformSections, convertSections, generateSections, compare };
};
