import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PipelinePreview } from "../PipelinePreview";

const setup = (props: Partial<React.ComponentProps<typeof PipelinePreview>> = {}) => {
  const onInputChange = jest.fn();
  const input = props.input ?? "abcd";
  const output = props.output ?? "ab";
  render(
    <PipelinePreview
      input={input}
      output={output}
      onInputChange={onInputChange}
      isRunning={false}
      stats={{ inputLength: input.length, outputLength: output.length, duration: 3 }}
      {...props}
    />,
  );
  const [inputBox, outputBox] = screen.getAllByRole("textbox") as HTMLTextAreaElement[];
  return { onInputChange, inputBox, outputBox };
};

describe("PipelinePreview", () => {
  it("shows an editable input and a read-only output", () => {
    const { onInputChange, inputBox, outputBox } = setup();
    fireEvent.change(inputBox, { target: { value: "new" } });
    expect(onInputChange).toHaveBeenCalledWith("new");
    expect(outputBox).toHaveValue("ab");
    expect(outputBox).toHaveAttribute("readonly");
  });

  it.each([
    ["ab", /Reduced by 50.0% \(2 chars\)/],
    ["abcdef", /Increased by 50.0% \(\+2 chars\)/],
    ["dcba", /Size unchanged/],
  ])("describes the size change to %s", (output, message) => {
    setup({ output });
    expect(screen.getByText("Modified")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
  });

  it("shows no change when input and output match", () => {
    setup({ output: "abcd" });
    expect(screen.queryByText("Modified")).not.toBeInTheDocument();
  });

  it("shows an error with the last good output", () => {
    const { outputBox } = setup({ error: "Step 1 failed" });
    expect(screen.getByText("Step 1 failed")).toBeInTheDocument();
    expect(outputBox).toHaveValue("ab");
    expect(screen.queryByText("Modified")).not.toBeInTheDocument();
  });

  it("closes the gaps between rows of a QR code, but leaves text alone", () => {
    const { outputBox } = setup({ output: "██▀▀ ▄\n█ ▄▄██" });
    expect(outputBox).toHaveClass("text-[17px]", "leading-[17px]", "tracking-[-1.8px]");
    cleanup();
    for (const output of ["plain text", "█ a chart label", "   \n"]) {
      expect(setup({ output }).outputBox).toHaveClass("text-sm", "leading-[17px]");
      cleanup();
    }
  });
});
