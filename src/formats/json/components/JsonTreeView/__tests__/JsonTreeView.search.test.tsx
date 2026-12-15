import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import JsonTreeView from "../JsonTreeView";
import { useNavigatorStore } from "../../../stores/useNavigatorStore";

jest.mock("react-window", () => ({
  FixedSizeList: React.forwardRef(function List(
    { itemCount, children: Row }: { itemCount: number; children: React.ElementType },
    ref,
  ) {
    React.useImperativeHandle(ref, () => ({ scrollToItem: jest.fn() }));
    return (
      <>
        {Array.from({ length: itemCount }, (_, index) => (
          <Row key={index} index={index} style={{}} />
        ))}
      </>
    );
  }),
}));
jest.mock("../../../../../stores", () => ({ useRootStore: () => ({}) }));
jest.mock("../../../../../stores/workspaceStore", () => ({ useWorkspaceStore: () => ({}) }));
jest.mock("../../../../../stores/splitViewStore", () => ({ useSplitViewStore: () => ({ splitView: {} }) }));
jest.mock("../../../../../formats", () => ({ detectFormat: () => "json" }));

const json = JSON.stringify({
  users: [{ name: "Ann", email: "ann@example.com" }, { name: "Bo" }],
  title: "Team",
});

describe("JsonTreeView single search box", () => {
  const onPathResolved = jest.fn();

  beforeEach(() => {
    jest.useFakeTimers();
    onPathResolved.mockClear();
    useNavigatorStore.setState({ navigators: {} });
  });
  afterEach(() => jest.useRealTimers());

  const search = (term: string) => {
    fireEvent.change(screen.getByLabelText("Search JSON Tree"), { target: { value: term } });
    act(() => {
      jest.advanceTimersByTime(400);
    });
  };
  const row = (path: string) => screen.queryByTestId(`json-node-${path}`);
  const renderTree = () =>
    render(<JsonTreeView jsonString={json} tabId="tab" onPathResolved={onPathResolved} />);

  it("jumps to a term that resolves as a path", () => {
    renderTree();
    search("users[1].name");

    expect(onPathResolved).toHaveBeenCalledWith("users[1].name");
    expect(row("users[1].name")).toBeInTheDocument();
    expect(row("title")).not.toBeInTheDocument();
  });

  it("searches values when a dotted term is not a path", () => {
    renderTree();
    search("ann@example.com");

    expect(onPathResolved).not.toHaveBeenCalled();
    expect(row("users[0].email")).toBeInTheDocument();
    expect(row("title")).not.toBeInTheDocument();
  });

  it("keeps the tree and explains why when a path does not resolve", () => {
    renderTree();
    search("users[9].name");

    expect(row("title")).toBeInTheDocument();
    expect(screen.getByText(/out of bounds/)).toBeInTheDocument();
  });

  it("does not move the editor for a search restored on mount", () => {
    useNavigatorStore.getState().setInputValue("tab", "users[1].name");
    renderTree();

    expect(onPathResolved).not.toHaveBeenCalled();
  });
});
