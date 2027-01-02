import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps, ContextType } from "react";
import { CanvasNodeInteractionContext } from "../nodes/CanvasNodeInteractionContext";
import { TextNode } from "../nodes/TextNode";

jest.mock("@xyflow/react", () => ({
  NodeResizer: () => null,
  Handle: () => null,
  Position: { Top: "top", Bottom: "bottom", Left: "left", Right: "right" },
}));

it("keeps the typed text when editing ends with Escape", () => {
  const commitText = jest.fn();
  const interaction = {
    commitText,
    beginEditing: jest.fn(),
    commitResize: jest.fn(),
    preparePointerSelection: jest.fn(),
    completePointerSelection: jest.fn(),
    syncFocusedItem: jest.fn(),
  } as unknown as ContextType<typeof CanvasNodeInteractionContext>;
  const item = { id: "text-1", type: "text", text: "", x: 0, y: 0, width: 200, height: 100, zIndex: 1, createdAt: 1, updatedAt: 1 };
  const props = { id: "text-1", data: { item, isEditing: true, isFocused: true }, selected: true } as unknown as ComponentProps<typeof TextNode>;

  render(
    <CanvasNodeInteractionContext.Provider value={interaction}>
      <TextNode {...props} />
    </CanvasNodeInteractionContext.Provider>,
  );

  const editor = screen.getByTestId("canvas-text-editor");
  fireEvent.change(editor, { target: { value: "Idea one" } });
  fireEvent.keyDown(editor, { key: "Escape" });

  expect(commitText).toHaveBeenCalledWith("text-1", "Idea one");
});
