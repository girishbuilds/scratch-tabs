export const MAX_COLUMN_WIDTH = 300;

// Sort, statistics, add, duplicate, delete and filter buttons, plus padding.
const HEADER_CONTROLS_WIDTH = 160;
const HEADER_CHAR_WIDTH = 9;
const CELL_CHAR_WIDTH = 8;
const CELL_PADDING = 24;

/** Approximate pixel width that fits a column's header and its sampled values. */
export function estimateColumnWidth(name: string, values: string[]): number {
  const header = name.length * HEADER_CHAR_WIDTH + HEADER_CONTROLS_WIDTH;
  const longest = values.reduce((max, value) => Math.max(max, value.length), 0);
  const cells = longest * CELL_CHAR_WIDTH + CELL_PADDING;
  return Math.min(Math.max(header, cells), MAX_COLUMN_WIDTH);
}
