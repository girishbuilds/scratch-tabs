export interface ArrowTableLike {
  schema?: { fields?: Array<{ name: string; type?: unknown }> };
  toArray: () => unknown[];
}

type ValueFormatter = (value: unknown) => unknown;

/** Epoch milliseconds to "2026-01-15" */
const formatDate = (iso: string): string => iso.slice(0, 10);

/** Epoch milliseconds to "2026-01-15 09:30:00", with milliseconds if there are any */
const formatTimestamp = (iso: string): string =>
  iso.replace("T", " ").replace(/(\.000)?Z$/, "");

const fromEpoch =
  (format: (iso: string) => string): ValueFormatter =>
  (value) => {
    const isEpoch = typeof value === "number" || typeof value === "bigint";
    if (!isEpoch && !(value instanceof Date)) return value;
    const date = new Date(isEpoch ? Number(value) : (value as Date));
    return Number.isNaN(date.getTime()) ? value : format(date.toISOString());
  };

/** Formatters for the DATE and TIMESTAMP columns of a result, by column name. */
export function getTemporalFormatters(
  table: Pick<ArrowTableLike, "schema">,
): Map<string, ValueFormatter> {
  const formatters = new Map<string, ValueFormatter>();
  for (const { name, type } of table.schema?.fields ?? []) {
    const typeName = String(type);
    if (typeName.startsWith("Date")) formatters.set(name, fromEpoch(formatDate));
    else if (typeName.startsWith("Timestamp")) {
      formatters.set(name, fromEpoch(formatTimestamp));
    }
  }
  return formatters;
}
