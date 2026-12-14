import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { EditorActions } from "../EditorActions";

jest.mock("../../../hooks/useJsonModals", () => ({
  useJsonModals: () => ({
    openStructureComparisonModal: jest.fn(),
    openEqualityCheckModal: jest.fn(),
    openDocumentationExportModal: jest.fn(),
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

describe("EditorActions indentation", () => {
  const data = { a: { b: 1 } };

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const renderWith = (editor: ReturnType<typeof createEditor>) =>
    render(<EditorActions editor={editor as never} tabId="tab" addTab={jest.fn()} />);

  const pick = (label: "2 spaces" | "4 spaces") => {
    fireEvent.click(screen.getByTitle("Select indentation"));
    fireEvent.click(screen.getByRole("button", { name: label }));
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
