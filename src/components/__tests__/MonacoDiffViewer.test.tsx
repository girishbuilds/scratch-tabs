import { describe, it, expect, beforeEach, jest } from "@jest/globals";
import { act, render } from "@testing-library/react";

const mockSetTheme = jest.fn();
const mockCreateDiffEditor = jest.fn(() => ({
  setModel: jest.fn(),
  dispose: jest.fn(),
}));

jest.mock("monaco-editor/esm/vs/editor/editor.api", () => ({
  editor: {
    createModel: (content: string) => ({
      getValue: () => content,
      setValue: jest.fn(),
      dispose: jest.fn(),
    }),
    createDiffEditor: mockCreateDiffEditor,
    setModelLanguage: jest.fn(),
    setTheme: mockSetTheme,
  },
}));
jest.mock("../../db", () => ({ getSetting: jest.fn(), setSetting: jest.fn() }));

import { MonacoDiffViewer } from "../MonacoDiffViewer";
import { useThemeStore } from "../../stores/themeStore";

const renderViewer = () =>
  render(<MonacoDiffViewer leftContent="a" rightContent="b" language="json" />);

describe("MonacoDiffViewer theme", () => {
  beforeEach(() => {
    mockSetTheme.mockClear();
    mockCreateDiffEditor.mockClear();
  });

  // The theme is shared by every editor, so a dark viewer would darken the main editor too
  it("opens light when the app is light", () => {
    useThemeStore.setState({ isDarkMode: false });
    renderViewer();

    expect(mockCreateDiffEditor).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ theme: "vs" }),
    );
    expect(mockSetTheme).not.toHaveBeenCalledWith("vs-dark");
  });

  it("follows a theme change without rebuilding the editor", () => {
    useThemeStore.setState({ isDarkMode: false });
    renderViewer();
    act(() => useThemeStore.setState({ isDarkMode: true }));

    expect(mockSetTheme).toHaveBeenLastCalledWith("vs-dark");
    expect(mockCreateDiffEditor).toHaveBeenCalledTimes(1);
  });
});
