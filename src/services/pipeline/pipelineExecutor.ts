/**
 * Pipeline Executor
 *
 * Pure functions for pipeline execution logic.
 * Used by both main thread (PipelineRunner) and Web Worker (pipelineWorker).
 *
 * This module contains NO worker-specific code (no postMessage, no self).
 * It is fully testable in Jest without browser APIs.
 */

import { operationRegistry } from "./OperationRegistry";
import { type Bytes, bytesToOutput, decodeUtf8, latin1ToBytes, utf8ToBytes } from "./bytes";
import {
  Pipeline,
  PipelineStep,
  ExecutionContext,
  StepResult,
  PipelineResult,
  PipelineExecutionOptions,
  OperationDefinition,
} from "./types";

/** Default execution options */
const DEFAULT_OPTIONS: Required<PipelineExecutionOptions> = {
  stepTimeout: 5000,
  totalTimeout: 30000,
  maxSteps: 50,
  maxInputSize: 10 * 1024 * 1024, // 10MB
  onStepComplete: () => { },
};

/**
 * Split input into lines, recognizing LF, CRLF, and lone CR line endings.
 */
function splitLines(input: string): string[] {
  return input.split(/\r\n|\r|\n/);
}

/**
 * Detect the line ending style of the input (falls back to "\n").
 */
function detectLineEnding(input: string): string {
  const match = input.match(/\r\n|\r|\n/);
  return match ? match[0] : "\n";
}

/**
 * Run an operation on the whole input. Line-based operations (see
 * `OperationDefinition.lineBased`) see LF-only text and their output is
 * converted back to the input's own line ending.
 */
async function executeWholeInput(
  operation: OperationDefinition,
  input: string,
  params: Record<string, unknown>,
  context: ExecutionContext,
): Promise<string> {
  const eol = operation.lineBased ? detectLineEnding(input) : "\n";
  const normalized = eol === "\n" ? input : splitLines(input).join("\n");
  const output = await operation.execute(normalized, params, context);
  const text = typeof output === "string" ? output : String(output ?? "");
  return eol === "\n" ? text : text.replace(/\n/g, eol);
}

/**
 * Run an operation on each line of the input. When any line yields bytes, the
 * bytes of the whole output are reported, with the text lines as UTF-8.
 */
async function executePerLine(
  operation: OperationDefinition,
  input: string,
  params: Record<string, unknown>,
  context: ExecutionContext,
): Promise<string> {
  const eol = detectLineEnding(input);
  const lines = splitLines(input);
  // The input shows one character per byte only when its bytes are not text
  const isRaw =
    context.inputBytes !== undefined && decodeUtf8(context.inputBytes) === null;
  const lineBytes: (Bytes | undefined)[] = new Array(lines.length);

  const outputs = await Promise.all(
    lines.map(async (line, idx) => {
      const result = await operation.execute(line, params, {
        ...context,
        lineIndex: idx,
        totalLines: lines.length,
        inputBytes: isRaw ? (latin1ToBytes(line) ?? undefined) : undefined,
        setOutputBytes: (bytes) => {
          lineBytes[idx] = bytes;
        },
      });
      return typeof result === "string" ? result : String(result ?? "");
    }),
  );

  if (!lineBytes.some(Boolean)) return outputs.join(eol);

  const eolBytes = utf8ToBytes(eol);
  const chunks = outputs.flatMap((output, idx) => {
    const bytes = lineBytes[idx] ?? utf8ToBytes(output);
    return idx === 0 ? [bytes] : [eolBytes, bytes];
  });
  const joined = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  return bytesToOutput(joined, context);
}

/** Run an operation in the mode it asks for. */
function executeOperation(
  operation: OperationDefinition,
  input: string,
  params: Record<string, unknown>,
  context: ExecutionContext,
  applyPerLine?: boolean,
): Promise<string> {
  const perLine =
    operation.processingMode === "line" ||
    (operation.processingMode === "configurable" && applyPerLine === true);
  return perLine
    ? executePerLine(operation, input, params, context)
    : executeWholeInput(operation, input, params, context);
}

/**
 * Create an execution context for a step
 */
export function createExecutionContext(
  originalInput: string,
  stepIndex: number,
  totalSteps: number,
  previousOutput: string,
  variables: Map<string, string> = new Map(),
): ExecutionContext {
  return {
    stepIndex,
    totalSteps,
    variables,
    getVariable: (name: string) => variables.get(name),
    setVariable: (name: string, value: string) => variables.set(name, value),
    _input: originalInput,
    _previousOutput: previousOutput,
    _stepIndex: stepIndex,
  };
}

/**
 * Execute a single pipeline step
 *
 * @param step - The step definition
 * @param input - Current input string
 * @param context - Execution context
 * @returns Step execution result
 */
export async function executeStep(
  step: PipelineStep,
  input: string,
  baseContext: ExecutionContext,
): Promise<StepResult> {
  const startTime = performance.now();
  const warnings: string[] = [];
  const context: ExecutionContext = {
    ...baseContext,
    warn: (message: string) => {
      if (!warnings.includes(message)) warnings.push(message);
    },
  };

  // Handle disabled steps
  if (!step.enabled) {
    return {
      stepId: step.id,
      operationId: step.operationId,
      input,
      output: input,
      duration: 0,
      skipped: true,
    };
  }

  // Get operation from registry
  const operation = operationRegistry.getById(step.operationId);
  if (!operation) {
    return {
      stepId: step.id,
      operationId: step.operationId,
      input,
      output: input,
      duration: performance.now() - startTime,
      skipped: false,
      error: `Operation '${step.operationId}' not found in registry`,
    };
  }

  try {
    const stringOutput = await executeOperation(
      operation,
      input,
      step.params,
      context,
      step.applyPerLine,
    );

    if (
      operation.warnIfUnchanged &&
      warnings.length === 0 &&
      stringOutput === input
    ) {
      warnings.push("This step did not change the input");
    }

    return {
      stepId: step.id,
      operationId: step.operationId,
      input,
      output: stringOutput,
      duration: performance.now() - startTime,
      skipped: false,
      ...(warnings.length > 0 && { warning: warnings.join("; ") }),
    };
  } catch (error) {
    return {
      stepId: step.id,
      operationId: step.operationId,
      input,
      output: input,
      duration: performance.now() - startTime,
      skipped: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Progress callback type for pipeline execution
 */
export type ProgressCallback = (stepIndex: number, totalSteps: number) => void;

/**
 * Execute a complete pipeline
 *
 * @param input - The input string to process
 * @param pipeline - The pipeline definition
 * @param options - Execution options
 * @param onProgress - Optional progress callback (called before each step)
 * @returns Pipeline execution result
 */
export async function executePipeline(
  input: string,
  pipeline: Pipeline,
  options: PipelineExecutionOptions = {},
  onProgress?: ProgressCallback,
): Promise<PipelineResult> {
  const opts = { ...DEFAULT_OPTIONS, ...options };
  const startTime = performance.now();

  // Validate input size
  if (input.length > opts.maxInputSize) {
    return {
      success: false,
      output: input,
      error: `Input size (${formatBytes(input.length)}) exceeds maximum allowed (${formatBytes(opts.maxInputSize)})`,
      stepResults: [],
      totalDuration: 0,
      variables: {},
    };
  }

  // Validate step count
  if (pipeline.steps.length > opts.maxSteps) {
    return {
      success: false,
      output: input,
      error: `Pipeline has ${pipeline.steps.length} steps, maximum allowed is ${opts.maxSteps}`,
      stepResults: [],
      totalDuration: 0,
      variables: {},
    };
  }

  // Initialize execution state
  const variables = new Map<string, string>();
  const stepResults: StepResult[] = [];
  let currentOutput = input;
  let currentBytes: Bytes | undefined;
  let success = true;
  let errorMessage: string | undefined;

  // Execute each step
  for (let i = 0; i < pipeline.steps.length; i++) {
    const step = pipeline.steps[i];

    // Check total timeout
    const elapsed = performance.now() - startTime;
    if (elapsed > opts.totalTimeout) {
      success = false;
      errorMessage = `Pipeline execution timed out after ${Math.round(elapsed)}ms`;
      break;
    }

    // Report progress
    onProgress?.(i, pipeline.steps.length);

    // Create context for this step
    const context = createExecutionContext(
      input,
      i,
      pipeline.steps.length,
      currentOutput,
      variables,
    );

    // Bytes belong only to the step that produced them: a text step leaves
    // this undefined, so the step after it encodes the new text instead.
    let outputBytes: Bytes | undefined;
    context.inputBytes = currentBytes;
    context.setOutputBytes = (bytes) => {
      outputBytes = bytes;
    };

    // Execute the step
    const stepResult = await executeStep(step, currentOutput, context);
    stepResults.push(stepResult);
    opts.onStepComplete(stepResult, i);

    if (stepResult.error) {
      success = false;
      errorMessage = `Step ${i + 1} (${step.operationId}) failed: ${stepResult.error}`;
      break;
    }

    // Update output for next step
    currentOutput = stepResult.output;
    if (!stepResult.skipped) currentBytes = outputBytes;

    // Handle variable assignment
    if (step.assignTo) {
      variables.set(step.assignTo, currentOutput);
    }
  }

  return {
    success,
    output: currentOutput,
    error: errorMessage,
    stepResults,
    totalDuration: performance.now() - startTime,
    variables: Object.fromEntries(variables),
  };
}

/**
 * Execute a single operation (not a full pipeline)
 *
 * @param operationId - The operation ID to execute
 * @param input - Input string
 * @param params - Operation parameters
 * @returns The operation result
 */
export async function executeSingleOperation(
  operationId: string,
  input: string,
  params: Record<string, unknown> = {},
  applyPerLine?: boolean,
): Promise<{ success: boolean; output: string; error?: string }> {
  const operation = operationRegistry.getById(operationId);

  if (!operation) {
    return {
      success: false,
      output: input,
      error: `Operation '${operationId}' not found in registry`,
    };
  }

  const context = createExecutionContext(input, 0, 1, input);

  try {
    const finalOutput = await executeOperation(
      operation,
      input,
      params,
      context,
      applyPerLine,
    );

    return {
      success: true,
      output: finalOutput,
    };
  } catch (error) {
    return {
      success: false,
      output: input,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Validate a pipeline definition
 *
 * @param pipeline - The pipeline to validate
 * @returns Validation result with errors array
 */
export function validatePipeline(pipeline: Pipeline): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];

  if (!pipeline.steps || pipeline.steps.length === 0) {
    errors.push("Pipeline has no steps");
    return { valid: false, errors };
  }

  for (let i = 0; i < pipeline.steps.length; i++) {
    const step = pipeline.steps[i];

    if (!step.id) {
      errors.push(`Step ${i + 1}: Missing step ID`);
    }

    if (!step.operationId) {
      errors.push(`Step ${i + 1}: Missing operation ID`);
    } else if (!operationRegistry.has(step.operationId)) {
      errors.push(
        `Step ${i + 1}: Operation '${step.operationId}' not found in registry`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Format bytes to human-readable string
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
