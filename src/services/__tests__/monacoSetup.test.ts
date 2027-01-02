import { describe, it, expect, beforeEach, jest } from "@jest/globals";

const mockConfig = jest.fn();
jest.mock("@monaco-editor/react", () => ({ loader: { config: mockConfig } }));

import * as monaco from "monaco-editor";
import { setupMonaco } from "../monacoSetup";

describe("setupMonaco", () => {
  beforeEach(() => {
    mockConfig.mockClear();
  });

  it("gives the loader the bundled Monaco and no download address", () => {
    setupMonaco();

    expect(mockConfig).toHaveBeenCalledTimes(1);
    const config = mockConfig.mock.calls[0][0] as { monaco: typeof monaco };
    expect(config.monaco.editor).toBe(monaco.editor);
    expect(config).not.toHaveProperty("paths");
  });

  it("serves workers itself and keeps the global that other code reads", () => {
    setupMonaco();

    expect(self.MonacoEnvironment?.getWorker).toBeInstanceOf(Function);
    const { monaco: globalMonaco } = window as unknown as {
      monaco: typeof monaco;
    };
    expect(globalMonaco.editor).toBe(monaco.editor);
  });
});
