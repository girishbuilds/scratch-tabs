import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { Toolbar, Indentation } from "../Toolbar";

jest.mock("../../../hooks/useJsonModals", () => ({
  useJsonModals: () => ({
    openStructureComparisonModal: jest.fn(),
    openEqualityCheckModal: jest.fn(),
    openDocumentationExportModal: jest.fn(),
    openCodeGenerationModal: jest.fn(),
    openSchemaValidationModal: jest.fn(),
    openExtractDataModal: jest.fn(),
    openCsvExportOptionsModal: jest.fn(),
  }),
}));
jest.mock("../CompareDropdown", () => ({ CompareDropdown: () => null }));
jest.mock("../../../../../stores/tabsStore", () => ({ useTabsStore: () => ({ tabs: [] }) }));
jest.mock("../../../../../stores/workspaceStore", () => ({
  useWorkspaceStore: () => ({ activeWorkspaceId: "workspace" }),
}));
jest.mock("../../../../../stores/diffModalStore", () => ({
  useDiffModalStore: () => ({ openDiffModalWithContent: jest.fn() }),
}));
jest.mock("../../../../../utils/jsonTabHelpers", () => ({
  getRecentJsonTabs: () => [],
  isValidJson: () => true,
}));
jest.mock("../../../../../services/contentProcessing", () => ({ contentProcessingService: {} }));

const createEditor = (initial: string) => {
  let value = initial;
  const editor = {
    getValue: () => value,
    getModel: () => ({}),
    focus: jest.fn(),
    trigger: jest.fn((_source: string, command: string, payload?: { text: string }) => {
      if (command === "type") value = payload!.text;
    }),
  };
  return editor;
};

const noop = () => {};

// The smart view owns the indentation, so hold it here the same way.
const Harness = ({ editor }: { editor: unknown }) => {
  const [indentation, setIndentation] = React.useState<Indentation>(2);
  return (
    <Toolbar
      editor={editor as never}
      tabId="tab"
      addTab={noop}
      indentation={indentation}
      onIndentationChange={setIndentation}
      isTreeOpen
      onToggleTree={noop}
      isQueryOpen={false}
      onToggleQuery={noop}
    />
  );
};

describe("Toolbar indentation", () => {
  const data = { a: { b: 1 } };

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const renderWith = (editor: ReturnType<typeof createEditor>) =>
    render(<Harness editor={editor} />);

  const pick = (label: "2 spaces" | "4 spaces") => {
    fireEvent.click(screen.getByTitle("Select indentation"));
    fireEvent.click(screen.getByRole("menuitem", { name: label }));
    act(() => {
      jest.runAllTimers();
    });
  };

  it("reformats the document as soon as an indentation is picked", () => {
    const editor = createEditor(JSON.stringify(data));
    renderWith(editor);

    pick("4 spaces");
    expect(editor.getValue()).toBe(JSON.stringify(data, null, 4));

    pick("2 spaces");
    expect(editor.getValue()).toBe(JSON.stringify(data, null, 2));
  });

  it("uses the picked indentation for later Format clicks", () => {
    const editor = createEditor(JSON.stringify(data));
    renderWith(editor);
    pick("4 spaces");

    fireEvent.click(screen.getByTitle("Format JSON (Pretty Print)"));
    act(() => {
      jest.runAllTimers();
    });

    expect(editor.getValue()).toBe(JSON.stringify(data, null, 4));
  });

  it("leaves invalid JSON alone", () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    const editor = createEditor("{ not json");
    renderWith(editor);

    pick("4 spaces");

    expect(editor.getValue()).toBe("{ not json");
  });
});

describe("Toolbar menus", () => {
  const open = (title: string) => fireEvent.click(screen.getByTitle(title));
  const choose = async (name: string) => {
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name }));
    });
  };

  it("applies a transformation and closes the menu", async () => {
    jest.useFakeTimers();
    const editor = createEditor('{ "b": 1, "a": 2 }');
    render(<Harness editor={editor} />);

    open("Transform JSON");
    await choose("Minify");
    act(() => {
      jest.runAllTimers();
    });

    expect(editor.getValue()).toBe('{"b":1,"a":2}');
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    jest.useRealTimers();
  });

  it("closes on Escape", () => {
    render(<Harness editor={createEditor("{}")} />);

    open("Generate code and schema");
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
