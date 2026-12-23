/**
 * Reads the values a program would see in a .env file.
 *
 * dotenvParser.ts works line by line, so that the smart view can write each
 * line back as it was. Quoted values may span lines, and escapes and comments
 * have to be resolved here, following dotenv and Node's util.parseEnv. The one
 * difference is a # without a space before it: like a shell, this keeps it.
 */

const BLANK_OR_COMMENT = /[ \t]*(?:#[^\r\n]*)?(?:\r\n|\r|\n|$)/y;
const NAME = /[ \t]*(?:export[ \t]+)?([^\s=#"'`]+)[ \t]*=[ \t]*/y;
const QUOTED = /(?:"((?:\\[\s\S]|[^"\\])*)"|'([^']*)'|`([^`]*)`)[ \t]*(?:#[^\r\n]*)?(?:\r\n|\r|\n|$)/y;
const REST_OF_LINE = /([^\r\n]*)(?:\r\n|\r|\n|$)/y;

const ESCAPES: Record<string, string> = { n: "\n", r: "\r", '"': '"', "\\": "\\", $: "$" };

export interface EnvValues {
  values: Record<string, string>;
  /** Lines that are neither blank, a comment nor NAME=value */
  skipped: number;
}

export function readEnvValues(content: string): EnvValues {
  const text = content.replace(/^\uFEFF/, "");
  const values = new Map<string, string>();
  let position = 0;
  let skipped = 0;

  const take = (pattern: RegExp): RegExpExecArray | null => {
    pattern.lastIndex = position;
    const match = pattern.exec(text);
    if (match) position = pattern.lastIndex;
    return match;
  };

  while (position < text.length) {
    if (take(BLANK_OR_COMMENT)) continue;
    const name = take(NAME)?.[1];
    if (name === undefined) {
      take(REST_OF_LINE);
      skipped++;
      continue;
    }
    const quoted = take(QUOTED);
    if (quoted) {
      const [, double, single, backtick] = quoted;
      const unescaped = double?.replace(/\\([\s\S])/g, (all, ch: string) => ESCAPES[ch] ?? all);
      values.set(name, unescaped ?? single ?? backtick);
    } else {
      const line = take(REST_OF_LINE)?.[1] ?? "";
      values.set(name, line.replace(/(^|\s)#.*$/, "").trim());
    }
  }
  return { values: Object.fromEntries(values), skipped };
}
