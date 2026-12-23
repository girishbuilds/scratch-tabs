import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { operationRegistry } from "../../../services/pipeline/OperationRegistry";
import { runPipelineAsync } from "../../../services/pipeline/PipelineRunner";
import { PipelineEditorModal } from "../PipelineEditorModal";

jest.mock("../../../services/pipeline/PipelineRunner", () => ({
  ...jest.requireActual("../../../services/pipeline/PipelineRunner"),
  runPipelineAsync: jest.fn(),
}));
jest.mock("../../../services/pipeline/pipelineStorage", () => ({
  getAllPipelines: jest.fn().mockResolvedValue([]),
  savePipeline: jest.fn(),
  deletePipeline: jest.fn(),
  toPipeline: jest.fn(),
}));

const openWithResult = async (result: { success: boolean; output: string; error?: string }) => {
  (runPipelineAsync as jest.Mock).mockResolvedValue({ stepResults: [], totalDuration: 1, variables: {}, ...result });
  render(<PipelineEditorModal initialContent="nothing here" onApply={jest.fn()} onClose={jest.fn()} />);
  fireEvent.change(screen.getByPlaceholderText("Search operations..."), { target: { value: "Test Step" } });
  fireEvent.click((await screen.findAllByTestId("operation-item"))[0]);
  await waitFor(() => expect(runPipelineAsync).toHaveBeenCalled());
  return screen.getAllByRole("textbox").find((box) => box.hasAttribute("readonly")) as HTMLTextAreaElement;
};

describe("PipelineEditorModal output", () => {
  beforeAll(() =>
    operationRegistry.register({
      id: "test.step",
      name: "Test Step",
      description: "",
      categories: ["utilities"],
      parameters: [],
      execute: () => "",
      source: "core",
    }),
  );
  beforeEach(() => jest.clearAllMocks());

  it("shows an empty result as empty, not as the input", async () => {
    const output = await openWithResult({ success: true, output: "" });
    await waitFor(() => expect(output).toHaveValue(""));
    expect(output).toHaveAttribute("placeholder", "The result is empty");
  });

  it("shows the result", async () => {
    const output = await openWithResult({ success: true, output: "done" });
    await waitFor(() => expect(output).toHaveValue("done"));
  });
});
