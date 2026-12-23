/** Helpers for running real pipelines in unit tests. */
import { operationRegistry } from "./OperationRegistry";
import { executePipeline } from "./pipelineExecutor";
import type { PipelineResult, PipelineStep } from "./types";

export type StepSpec = [
  id: string,
  params?: Record<string, unknown>,
  extra?: Partial<PipelineStep>,
];

/** Run steps with each operation's default parameters filled in, as the UI does. */
export function runSteps(input: string, specs: StepSpec[]): Promise<PipelineResult> {
  const steps = specs.map(([operationId, params, extra], index) => {
    const operation = operationRegistry.getById(operationId);
    if (!operation) throw new Error(`Operation '${operationId}' is not registered`);
    const defaults = Object.fromEntries(
      operation.parameters.filter((p) => p.default !== undefined).map((p) => [p.name, p.default]),
    );
    return {
      id: `s${index}`,
      operationId,
      params: { ...defaults, ...params },
      enabled: true,
      ...extra,
    };
  });
  return executePipeline(input, { id: "test", name: null, steps });
}

/** Run steps and return the output, throwing if a step fails. */
export async function run(input: string, ...specs: StepSpec[]): Promise<string> {
  const result = await runSteps(input, specs);
  if (!result.success) throw new Error(result.error);
  return result.output;
}
