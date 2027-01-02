export type CsvDelimiter = "," | "\t" | ";" | "|";

const DELIMITERS: readonly CsvDelimiter[] = [",", "\t", ";", "|"];

/** Most frequent delimiter in the header row, ignoring quoted text. */
export function detectDelimiter(content: string): CsvDelimiter | null {
  const counts = new Map<string, number>(DELIMITERS.map((d) => [d, 0]));
  let inQuotes = false;

  for (const char of content) {
    if (char === '"') inQuotes = !inQuotes;
    else if (char === "\n" && !inQuotes) break;
    else if (!inQuotes && counts.has(char)) {
      counts.set(char, (counts.get(char) ?? 0) + 1);
    }
  }

  let best: CsvDelimiter | null = null;
  for (const delimiter of DELIMITERS) {
    const count = counts.get(delimiter) ?? 0;
    if (count > (best ? (counts.get(best) ?? 0) : 0)) best = delimiter;
  }
  return best;
}

/**
 * Tidies the spacing around unquoted fields. Quoted fields are copied exactly,
 * including any delimiters, line breaks and spaces inside the quotes.
 */
export function formatDelimited(content: string): string {
  const delimiter = detectDelimiter(content);
  let output = "";
  let field = "";
  let inQuotes = false;

  const flushField = () => {
    output += field.trim();
    field = "";
  };

  for (let i = 0; i < content.length; i++) {
    const char = content[i];

    if (inQuotes) {
      field += char;
      if (char === '"') {
        if (content[i + 1] === '"') field += content[++i];
        else inQuotes = false;
      }
    } else if (char === '"' && field.trim() === "") {
      // Only a quote at the start of a field opens a quoted field
      inQuotes = true;
      field += char;
    } else if (char === delimiter || char === "\n") {
      flushField();
      output += char;
    } else {
      field += char;
    }
  }

  // An unclosed quote means the content is malformed, so leave it alone
  if (inQuotes) return content;

  flushField();
  return output;
}
