import { useCallback } from "react";
import * as monaco from "monaco-editor"; // Import monaco namespace
import { unstringifyJson } from "../utils/unstringify";
import { extractJsonFromText } from "../utils/extractJson";
import {
  flattenJson,
  formatJson,
  minifyJson,
  removeEmptyValues,
  sortJsonKeys,
  unflattenJson,
} from "../actions/jsonOperations";
import { Tab } from "../../../types";

export const useJsonOperations = (
  editor: monaco.editor.IStandaloneCodeEditor | null, // Allow editor to be null initially
  addBackgroundTab?: (tab: Tab) => void, // Optional function to add background tabs
) => {
  // Helper function to apply edits while preserving undo stack
  const applyEdit = useCallback(
    (newContent: string, source: string) => {
      if (!editor) return; // Guard against null editor

      const model = editor.getModel();
      if (!model) return; // Guard against null model

      const fullRange = model.getFullModelRange();

      // Use executeEdits to integrate with undo stack
      editor.executeEdits(
        source, // Source identifier for the edits (optional but good practice)
        [
          {
            range: fullRange,
            text: newContent,
            forceMoveMarkers: true, // Adjust markers like errors/warnings
          },
        ],
        // Define how the selection should be after the edit
        // Here, we set the cursor to the beginning of the document
        () => [new monaco.Selection(1, 1, 1, 1)],
      );
    },
    [editor],
  );

  const handleFormat = useCallback(() => {
    if (!editor) return;
    // Built-in format action usually handles undo stack correctly
    editor.getAction("editor.action.formatDocument")?.run();
  }, [editor]);

  const handleMinify = useCallback(() => {
    if (!editor) return;
    try {
      applyEdit(minifyJson(editor.getValue()), "json.minify");
    } catch (error) {
      console.error("Failed to minify JSON:", error);
      // Optionally show an error to the user (e.g., using a notification system)
    }
  }, [editor, applyEdit]);

  const handleSortKeys = useCallback(() => {
    if (!editor) return;
    try {
      applyEdit(sortJsonKeys(editor.getValue()), "json.sortKeys");
    } catch (error) {
      console.error("Failed to sort JSON keys:", error);
    }
  }, [editor, applyEdit]);

  const handleFlatten = useCallback(() => {
    if (!editor) return;
    try {
      applyEdit(flattenJson(editor.getValue()), "json.flatten");
    } catch (error) {
      console.error("Failed to flatten JSON:", error);
    }
  }, [editor, applyEdit]);

  const handleUnflatten = useCallback(() => {
    if (!editor) return;
    try {
      applyEdit(unflattenJson(editor.getValue()), "json.unflatten");
    } catch (error) {
      console.error("Failed to unflatten JSON:", error);
    }
  }, [editor, applyEdit]);

  const handleRemoveEmpty = useCallback(() => {
    if (!editor) return;
    try {
      applyEdit(removeEmptyValues(editor.getValue()), "json.removeEmpty");
    } catch (error) {
      console.error("Failed to remove empty values:", error);
    }
  }, [editor, applyEdit]);

  const handleRemoveComments = useCallback(() => {
    if (!editor) return;
    try {
      const content = editor.getValue();

      // Remove comments while respecting JSON string boundaries
      const removeJsonComments = (text: string): string => {
        let result = "";
        let inString = false;
        let escaped = false;
        let i = 0;

        while (i < text.length) {
          const current = text[i];
          const next = text[i + 1];

          if (escaped) {
            // Handle escaped characters
            result += current;
            escaped = false;
            i++;
            continue;
          }

          if (current === "\\" && inString) {
            // Handle escape sequences inside strings
            escaped = true;
            result += current;
            i++;
            continue;
          }

          if (current === '"') {
            // Toggle string state
            inString = !inString;
            result += current;
            i++;
            continue;
          }

          if (!inString) {
            // Check for comments only when outside strings
            if (current === "/" && next === "/") {
              // Single line comment - skip until end of line
              while (i < text.length && text[i] !== "\n") {
                i++;
              }
              // Keep the newline character
              if (i < text.length && text[i] === "\n") {
                result += text[i];
                i++;
              }
              continue;
            }

            if (current === "/" && next === "*") {
              // Multi-line comment - skip until */
              i += 2; // Skip /*
              while (i < text.length - 1) {
                if (text[i] === "*" && text[i + 1] === "/") {
                  i += 2; // Skip */
                  break;
                }
                i++;
              }
              continue;
            }
          }

          // Regular character - add to result
          result += current;
          i++;
        }

        return result;
      };

      const noComments = removeJsonComments(content);

      // Remove empty lines that might be left after comment removal
      const noEmptyLines = noComments
        .split("\n")
        .filter((line) => line.trim())
        .join("\n");

      applyEdit(noEmptyLines, "json.removeComments");
    } catch (error) {
      console.error("Failed to remove comments:", error);
    }
  }, [editor, applyEdit]);

  // --- Operations that DON'T modify the editor directly ---
  // --- These don't need the applyEdit helper ---

  const handleStringify = useCallback(() => {
    if (!editor) return;
    try {
      const content = editor.getValue(); // Get the raw text content (which should be JSON)
      try {
        JSON.parse(content); // Try parsing to validate
      } catch (parseError) {
        console.error("Cannot stringify invalid JSON:", parseError);
        return; // Stop if the input JSON is invalid
      }

      const stringifiedRepresentation = JSON.stringify(content);
      applyEdit(stringifiedRepresentation, "json.stringify"); // Use applyEdit to directly update editor
    } catch (error) {
      console.error("Failed during stringify operation:", error);
    }
  }, [editor, applyEdit]);

  // --- Unstringify operation ---
  const handleUnstringify = useCallback(() => {
    if (!editor) return;
    try {
      const content = editor.getValue();
      // Use the statically imported unstringify utility
      const unstringified = unstringifyJson(content);
      applyEdit(unstringified, "json.unstringify");
    } catch (error) {
      console.error("Failed to unstringify JSON:", error);
    }
  }, [editor, applyEdit]);

  // --- Extract JSON operation ---
  const handleExtractJson = useCallback(() => {
    if (!editor || !addBackgroundTab) return;

    try {
      const content = editor.getValue();
      const extractedJsons = extractJsonFromText(content);

      if (extractedJsons.length === 0) {
        return;
      }

      // Replace the current editor content with the first JSON found
      const firstJson = extractedJsons[0];
      let formattedJson: string;

      if (firstJson.isStringified) {
        formattedJson = firstJson.content; // Already formatted by extractJson
      } else {
        try {
          formattedJson = formatJson(firstJson.content);
        } catch (e) {
          formattedJson = firstJson.content; // Use as-is if formatting fails
        }
      }

      applyEdit(formattedJson, "json.extract");

      // Create background tabs for any additional JSON found
      if (extractedJsons.length > 1) {
        for (let i = 1; i < extractedJsons.length; i++) {
          const jsonExtract = extractedJsons[i];
          let tabContent: string;

          if (jsonExtract.isStringified) {
            tabContent = jsonExtract.content; // Already formatted
          } else {
            try {
              tabContent = formatJson(jsonExtract.content);
            } catch (e) {
              tabContent = jsonExtract.content; // Use as-is if formatting fails
            }
          }

          const newTab: Tab = {
            id: crypto.randomUUID(),
            title: `Extracted JSON ${i + 1}`,
            content: tabContent,
            language: "json",
            languageLocked: true, // Lock to JSON as requested
            cursorPosition: { lineNumber: 1, column: 1 },
            dateCreated: Date.now(),
            lastModified: Date.now(),
            workspaceId: "", // Will be set by the store
            isPinned: false,
          };

          addBackgroundTab(newTab);
        }
      }
    } catch (error) {
      console.error("Failed to extract JSON:", error);
    }
  }, [editor, addBackgroundTab, applyEdit]);

  return {
    handleFormat,
    handleMinify,
    handleSortKeys,
    handleFlatten,
    handleUnflatten,
    handleRemoveEmpty,
    handleRemoveComments,
    handleStringify,
    handleUnstringify,
    handleExtractJson,
  };
};
