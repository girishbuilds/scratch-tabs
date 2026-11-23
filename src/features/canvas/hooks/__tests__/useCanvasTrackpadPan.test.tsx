import { createRef } from "react";
import { render } from "@testing-library/react";
import type { Viewport } from "@xyflow/react";
import { useCanvasTrackpadPan } from "../useCanvasTrackpadPan";

interface HarnessProps {
  getViewport: () => Viewport | null;
  setViewport: (viewport: Viewport) => void;
  rootRef: React.RefObject<HTMLDivElement | null>;
  className?: string;
}

const Harness = ({
  rootRef,
  getViewport,
  setViewport,
  className,
}: HarnessProps) => {
  useCanvasTrackpadPan({ rootRef, getViewport, setViewport });
  return (
    <div ref={rootRef} data-testid="root">
      <div className="react-flow__renderer">
        <div data-testid="pane" className={className} />
      </div>
      <div data-testid="outside" />
    </div>
  );
};

const wheel = (
  target: Element,
  init: WheelEventInit & { wheelDeltaY?: number },
) => {
  const { wheelDeltaY, ...rest } = init;
  const event = new WheelEvent("wheel", {
    bubbles: true,
    cancelable: true,
    ...rest,
  });
  if (wheelDeltaY !== undefined) {
    Object.defineProperty(event, "wheelDeltaY", { value: wheelDeltaY });
  }
  target.dispatchEvent(event);
  return event;
};

describe("useCanvasTrackpadPan", () => {
  const setup = (
    className?: string,
    viewport: Viewport | null = { x: 0, y: 0, zoom: 1 },
  ) => {
    const rootRef = createRef<HTMLDivElement>();
    const getViewport = jest.fn(() => viewport);
    const setViewport = jest.fn();
    const view = render(
      <Harness
        rootRef={rootRef}
        getViewport={getViewport}
        setViewport={setViewport}
        className={className}
      />,
    );
    return { ...view, setViewport, pane: view.getByTestId("pane") };
  };

  it("pans on a two-finger vertical scroll and blocks React Flow's zoom", () => {
    const { pane, setViewport } = setup();
    const event = wheel(pane, { deltaY: 7, wheelDeltaY: -21 });

    expect(setViewport).toHaveBeenCalledWith({ x: 0, y: -7, zoom: 1 });
    expect(event.defaultPrevented).toBe(true);
  });

  it("pans on a sideways two-finger scroll", () => {
    const { pane, setViewport } = setup();
    wheel(pane, { deltaX: 12, deltaY: 0, wheelDeltaY: 0 });

    expect(setViewport).toHaveBeenCalledWith({ x: -12, y: 0, zoom: 1 });
  });

  it("stops the event before it reaches React Flow's own listeners", () => {
    const { pane } = setup();
    const downstream = jest.fn();
    pane.addEventListener("wheel", downstream);

    wheel(pane, { deltaY: 7, wheelDeltaY: -21 });

    expect(downstream).not.toHaveBeenCalled();
  });

  it("leaves pinch zoom (ctrlKey) to React Flow", () => {
    const { pane, setViewport } = setup();
    const downstream = jest.fn();
    pane.addEventListener("wheel", downstream);

    const event = wheel(pane, { deltaY: 3.5, ctrlKey: true });

    expect(setViewport).not.toHaveBeenCalled();
    expect(downstream).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(false);
  });

  it("leaves mouse wheel notches to React Flow", () => {
    const { pane, setViewport } = setup();
    const downstream = jest.fn();
    pane.addEventListener("wheel", downstream);

    wheel(pane, { deltaY: 100, wheelDeltaY: -120 });

    expect(setViewport).not.toHaveBeenCalled();
    expect(downstream).toHaveBeenCalledTimes(1);
  });

  it("ignores wheel events outside the pane", () => {
    const { getByTestId, setViewport } = setup();
    wheel(getByTestId("outside"), { deltaY: 7, wheelDeltaY: -21 });

    expect(setViewport).not.toHaveBeenCalled();
  });

  it("ignores wheel events inside nowheel regions", () => {
    const { pane, setViewport } = setup("nowheel");
    wheel(pane, { deltaY: 7, wheelDeltaY: -21 });

    expect(setViewport).not.toHaveBeenCalled();
  });

  it("does nothing when the viewport is not available yet", () => {
    const { pane, setViewport } = setup(undefined, null);
    const event = wheel(pane, { deltaY: 7, wheelDeltaY: -21 });

    expect(setViewport).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("removes its listener on unmount", () => {
    const { pane, setViewport, unmount } = setup();
    unmount();
    wheel(pane, { deltaY: 7, wheelDeltaY: -21 });

    expect(setViewport).not.toHaveBeenCalled();
  });
});
