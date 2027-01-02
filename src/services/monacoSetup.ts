import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import EditorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import CssWorker from "monaco-editor/esm/vs/language/css/css.worker?worker";
import HtmlWorker from "monaco-editor/esm/vs/language/html/html.worker?worker";
import JsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker";
import TsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";

const createWorker = (label: string): Worker => {
  switch (label) {
    case "json":
      return new JsonWorker();
    case "css":
    case "scss":
    case "less":
      return new CssWorker();
    case "html":
    case "handlebars":
    case "razor":
      return new HtmlWorker();
    case "typescript":
    case "javascript":
      return new TsWorker();
    default:
      return new EditorWorker();
  }
};

/**
 * Makes every editor use the Monaco that ships with the app. Without this,
 * @monaco-editor/react downloads its own copy from a CDN, so editors cannot
 * open offline and the app runs two separate Monaco instances.
 *
 * Call this before anything calls loader.init() or renders an <Editor>.
 */
export const setupMonaco = (): void => {
  self.MonacoEnvironment = {
    getWorker: (_workerId, label) => createWorker(label),
  };
  loader.config({ monaco });

  // The CDN build set this global itself. The Diagram Editor, YAML schemas and
  // the e2e tests read it.
  (window as unknown as { monaco: typeof monaco }).monaco = monaco;
};
