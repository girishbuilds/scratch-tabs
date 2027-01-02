import React from "react";
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { usePasteAnywhere } from "../usePasteAnywhere";

const Harness: React.FC<{ onPasteText: (text: string) => void }> = ({ onPasteText }) => {
  usePasteAnywhere(onPasteText);
  return <input aria-label="field" />;
};

const paste = (target: Element, text: string) => {
  const event = createEvent.paste(target, { clipboardData: { getData: () => text } });
  fireEvent(target, event);
  return event;
};

describe("usePasteAnywhere", () => {
  it("handles a paste when nothing has focus", () => {
    const onPasteText = jest.fn();
    render(<Harness onPasteText={onPasteText} />);

    const event = paste(document.body, '{"a":1}');

    expect(onPasteText).toHaveBeenCalledWith('{"a":1}');
    expect(event.defaultPrevented).toBe(true);
  });

  it("leaves pastes into fields alone", () => {
    const onPasteText = jest.fn();
    render(<Harness onPasteText={onPasteText} />);

    const event = paste(screen.getByLabelText("field"), "text");

    expect(onPasteText).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(false);
  });

  it("ignores an empty clipboard and stops listening after unmount", () => {
    const onPasteText = jest.fn();
    const { unmount } = render(<Harness onPasteText={onPasteText} />);

    paste(document.body, "");
    unmount();
    paste(document.body, "text");

    expect(onPasteText).not.toHaveBeenCalled();
  });
});
