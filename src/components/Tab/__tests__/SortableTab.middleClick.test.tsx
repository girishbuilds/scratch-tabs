import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SortableTab } from "../SortableTab";
import { createTab } from "../../../utils/tabUtils";

jest.mock("@dnd-kit/sortable", () => ({
  useSortable: () => ({
    attributes: {},
    listeners: {},
    setNodeRef: jest.fn(),
    transform: null,
    transition: null,
    isDragging: false,
  }),
}));

const renderTab = (overrides: Parameters<typeof createTab>[0]) => {
  const onClose = jest.fn();
  render(
    <SortableTab
      tab={createTab({ title: "Notes", ...overrides })}
      isActive
      isEditing={false}
      editingTitle=""
      maxLineCount={1}
      onClick={jest.fn()}
      onClose={onClose}
      onDoubleClick={jest.fn()}
      onContextMenu={jest.fn()}
      onEditChange={jest.fn()}
      onEditSubmit={jest.fn()}
      onEditCancel={jest.fn()}
      onMouseEnterTab={jest.fn()}
      onMouseLeaveTab={jest.fn()}
    />,
  );
  return { onClose, middleClick: () => fireEvent.mouseDown(screen.getByTestId("tab-Notes"), { button: 1 }) };
};

describe("middle-clicking a tab", () => {
  it("asks before closing a tab with content", async () => {
    const { onClose, middleClick } = renderTab({ content: "important" });
    middleClick();

    expect(await screen.findByRole("alertdialog")).toHaveTextContent("cannot be recovered");
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("keeps the tab when the question is dismissed with Escape", async () => {
    const { onClose, middleClick } = renderTab({ content: "important" });
    middleClick();
    await screen.findByRole("alertdialog");

    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    fireEvent.keyDown(document.body, { key: "Escape" });

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes an empty tab at once", async () => {
    const { onClose, middleClick } = renderTab({ content: "" });
    middleClick();
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  });

  it("leaves a pinned tab open", async () => {
    const { onClose, middleClick } = renderTab({ content: "", isPinned: true });
    middleClick();
    await Promise.resolve();
    expect(onClose).not.toHaveBeenCalled();
  });
});
