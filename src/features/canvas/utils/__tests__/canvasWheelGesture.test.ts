import {
  TRACKPAD_LATCH_MS,
  createTrackpadScrollDetector,
  getTrackpadPanViewport,
  type CanvasWheelSample,
} from "../canvasWheelGesture";

const sample = (
  overrides: Partial<CanvasWheelSample> = {},
): CanvasWheelSample => ({
  deltaX: 0,
  deltaY: 0,
  deltaMode: 0,
  ctrlKey: false,
  shiftKey: false,
  ...overrides,
});

describe("createTrackpadScrollDetector", () => {
  let time: number;
  const detector = () => createTrackpadScrollDetector(() => time);

  beforeEach(() => {
    time = 1_000;
  });

  it("treats pinch gestures (ctrlKey) as not a trackpad scroll", () => {
    expect(
      detector()(sample({ ctrlKey: true, deltaY: 3.5, wheelDeltaY: -10.5 })),
    ).toBe(false);
  });

  it("treats line/page delta modes as a mouse wheel", () => {
    expect(detector()(sample({ deltaMode: 1, deltaY: 3 }))).toBe(false);
    expect(detector()(sample({ deltaMode: 2, deltaY: 1 }))).toBe(false);
  });

  it("treats shift+wheel as a mouse wheel", () => {
    expect(detector()(sample({ shiftKey: true, deltaX: 4 }))).toBe(false);
  });

  it("detects a mouse wheel notch via the legacy 120 multiple", () => {
    expect(detector()(sample({ deltaY: 100, wheelDeltaY: -120 }))).toBe(false);
    expect(detector()(sample({ deltaY: 200, wheelDeltaY: -240 }))).toBe(false);
  });

  it("detects vertical trackpad scrolling by its non-notch wheelDeltaY", () => {
    expect(detector()(sample({ deltaY: 7, wheelDeltaY: -21 }))).toBe(true);
  });

  it("detects any horizontal movement as a trackpad", () => {
    expect(detector()(sample({ deltaX: 5, deltaY: 0, wheelDeltaY: 0 }))).toBe(
      true,
    );
    expect(detector()(sample({ deltaX: -2 }))).toBe(true);
  });

  it("falls back to fractional deltaY when wheelDeltaY is unavailable", () => {
    expect(detector()(sample({ deltaY: 2.5 }))).toBe(true);
    expect(detector()(sample({ deltaY: 3 }))).toBe(false);
  });

  it("keeps treating notch-like momentum events as trackpad within the latch window", () => {
    const detect = detector();
    expect(detect(sample({ deltaY: 7, wheelDeltaY: -21 }))).toBe(true);

    time += TRACKPAD_LATCH_MS - 1;
    expect(detect(sample({ deltaY: 40, wheelDeltaY: -120 }))).toBe(true);
  });

  it("returns to mouse classification once the latch window expires", () => {
    const detect = detector();
    expect(detect(sample({ deltaY: 7, wheelDeltaY: -21 }))).toBe(true);

    time += TRACKPAD_LATCH_MS + 1;
    expect(detect(sample({ deltaY: 100, wheelDeltaY: -120 }))).toBe(false);
  });

  it("does not latch from events it rejects", () => {
    const detect = detector();
    expect(detect(sample({ ctrlKey: true, deltaY: 2.5 }))).toBe(false);
    expect(detect(sample({ deltaY: 100, wheelDeltaY: -120 }))).toBe(false);
  });
});

describe("getTrackpadPanViewport", () => {
  it("moves the canvas opposite to the scroll delta and keeps zoom", () => {
    expect(
      getTrackpadPanViewport(
        { x: 100, y: 50, zoom: 1.5 },
        { deltaX: 10, deltaY: 30 },
      ),
    ).toEqual({ x: 90, y: 20, zoom: 1.5 });
  });

  it("pans right and up for negative deltas", () => {
    expect(
      getTrackpadPanViewport(
        { x: 0, y: 0, zoom: 1 },
        { deltaX: -4, deltaY: -8 },
      ),
    ).toEqual({ x: 4, y: 8, zoom: 1 });
  });
});
