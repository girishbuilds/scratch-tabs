import { describe, it, expect, beforeEach, jest } from "@jest/globals";

const emptyTab = (id: string) => ({ id, title: id, content: "", workspaceId: "ws1" });
const mockTabs = [emptyTab("a"), emptyTab("b"), emptyTab("c")];

jest.mock("../tabsStore", () => ({
  useTabsStore: { getState: () => ({ tabs: mockTabs }) },
}));
jest.mock("../splitViewStore", () => ({
  useSplitViewStore: {
    getState: () => ({
      splitView: { isSplit: false, leftTabs: ["a", "b", "c"], rightTabs: [] },
    }),
  },
}));
jest.mock("../workspaceStore", () => ({
  useWorkspaceStore: {
    getState: () => ({ ensureWorkspace: () => Promise.resolve("ws1") }),
  },
}));
jest.mock("../sidebarStore", () => ({
  useSidebarStore: { getState: () => ({ expandWorkspace: jest.fn() }) },
}));
jest.mock("../editorStore", () => ({ useEditorStore: { getState: jest.fn() } }));
jest.mock("../broadcastStore", () => ({ broadcastManager: {} }));
jest.mock("../../services/modelManager", () => ({ modelManager: {} }));
jest.mock("../../services/tabDocumentAdapter", () => ({
  tabDocumentAdapterResolver: { resolve: jest.fn() },
}));
jest.mock("../../db", () => ({
  incrementSetting: jest.fn(),
  StorageProviderFactory: { getProvider: jest.fn().mockReturnValue({}) },
}));

import { useRootStore } from "../rootStore";

describe("RootStore.handleNewTab at the empty tab limit", () => {
  const addTab = jest.fn();
  const setActiveTab = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    Object.defineProperty(globalThis, "crypto", {
      configurable: true,
      value: { randomUUID: () => "new-id" },
    });
    useRootStore.setState({ addTab, setActiveTab });
  });

  it("never drops pasted content", async () => {
    const id = await useRootStore.getState().handleNewTab(false, "my pasted text");

    expect(id).toBe("new-id");
    expect(addTab).toHaveBeenCalledWith(
      expect.objectContaining({ content: "my pasted text" }),
      false,
    );
  });

  it("switches to the last empty tab instead of doing nothing", async () => {
    const id = await useRootStore.getState().handleNewTab(false);

    expect(id).toBeUndefined();
    expect(addTab).not.toHaveBeenCalled();
    expect(setActiveTab).toHaveBeenCalledWith("c");
  });
});
