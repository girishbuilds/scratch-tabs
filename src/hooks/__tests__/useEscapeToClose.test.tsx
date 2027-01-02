import { fireEvent, renderHook } from "@testing-library/react";
import { useEscapeToClose } from "../useEscapeToClose";

const pressEscape = () => fireEvent.keyDown(document.body, { key: "Escape" });

describe("useEscapeToClose", () => {
  it("closes an open dialog", () => {
    const onClose = jest.fn();
    renderHook(() => useEscapeToClose(onClose));
    pressEscape();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does nothing while the dialog is closed", () => {
    const onClose = jest.fn();
    renderHook(() => useEscapeToClose(onClose, false));
    pressEscape();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes only the top dialog, then the one below", () => {
    const closeBottom = jest.fn();
    const closeTop = jest.fn();
    renderHook(() => useEscapeToClose(closeBottom));
    const top = renderHook(() => useEscapeToClose(closeTop));

    pressEscape();
    expect(closeTop).toHaveBeenCalledTimes(1);
    expect(closeBottom).not.toHaveBeenCalled();

    top.unmount();
    pressEscape();
    expect(closeBottom).toHaveBeenCalledTimes(1);
  });

  it("ignores an Escape that something inside the dialog already used", () => {
    const onClose = jest.fn();
    renderHook(() => useEscapeToClose(onClose));
    const inner = document.createElement("div");
    inner.addEventListener("keydown", (event) => event.preventDefault());
    document.body.appendChild(inner);

    fireEvent.keyDown(inner, { key: "Escape" });

    expect(onClose).not.toHaveBeenCalled();
    inner.remove();
  });
});
