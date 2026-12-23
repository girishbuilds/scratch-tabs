/**
 * Colour Pipeline Operations
 */

import { operationRegistry } from "../../services/pipeline/OperationRegistry";
import type { OperationDefinition } from "../../services/pipeline/types";
import { hexToRgb, hslToRgb, rgbToHex, rgbToHsl } from "./utils/colourUtils";

interface Colour {
  r: number;
  g: number;
  b: number;
  /** 0 to 1, or undefined when the source has no alpha */
  a?: number;
}

const COLOUR_RE =
  /(?<![\w&#])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])|\b(?:rgb|hsl)a?\(\s*[^()]*\)/gi;

function parseAlpha(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const alpha = value.endsWith("%") ? parseFloat(value) / 100 : parseFloat(value);
  return Math.min(1, Math.max(0, alpha));
}

function parseColour(source: string): Colour | null {
  if (source.startsWith("#")) {
    let hex = source.slice(1);
    if (hex.length <= 4) hex = [...hex].map((digit) => digit + digit).join("");
    return {
      ...hexToRgb(hex.slice(0, 6)),
      a: hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : undefined,
    };
  }

  const parts = source
    .slice(source.indexOf("(") + 1, -1)
    .split(/[\s,/]+/)
    .filter(Boolean);
  // Leave anything that is not a plain list of numbers, such as var(), alone
  if (parts.length < 3 || parts.length > 4) return null;
  if (!parts.every((part) => /^[+-]?[\d.]+(?:%|deg)?$/.test(part))) return null;

  const a = parseAlpha(parts[3]);
  if (/^hsl/i.test(source)) {
    const hue = ((parseFloat(parts[0]) % 360) + 360) % 360;
    return { ...hslToRgb(hue, parseFloat(parts[1]), parseFloat(parts[2])), a };
  }
  const [r, g, b] = parts
    .slice(0, 3)
    .map((part) => Math.round(part.endsWith("%") ? parseFloat(part) * 2.55 : parseFloat(part)));
  return { r, g, b, a };
}

function formatColour({ r, g, b, a }: Colour, format: string): string {
  const alpha = a === undefined ? undefined : Math.round(a * 1000) / 1000;
  if (format === "rgb") {
    return alpha === undefined ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  if (format === "hsl") {
    const { h, s, l } = rgbToHsl(r, g, b);
    return alpha === undefined ? `hsl(${h}, ${s}%, ${l}%)` : `hsla(${h}, ${s}%, ${l}%, ${alpha})`;
  }
  const alphaHex = a === undefined ? "" : Math.round(a * 255).toString(16).padStart(2, "0");
  return rgbToHex(r, g, b) + alphaHex;
}

export const colourOperations: OperationDefinition[] = [
  {
    id: "colour.convert",
    name: "Convert Colours",
    description: "Convert every HEX, RGB and HSL colour in the text, such as a stylesheet, to one format",
    categories: ["conversion", "web"],
    parameters: [
      {
        name: "format",
        label: "Convert To",
        type: "select",
        default: "hex",
        options: [
          { value: "hex", label: "HEX" },
          { value: "rgb", label: "RGB" },
          { value: "hsl", label: "HSL" },
        ],
      },
    ],
    execute: (input, params) =>
      input.replace(COLOUR_RE, (source) => {
        const colour = parseColour(source);
        return colour ? formatColour(colour, String(params.format ?? "hex")) : source;
      }),
    keywords: ["colour", "color", "hex", "rgb", "hsl", "css", "convert"],
    source: "tablet",
  },
];

colourOperations.forEach((op) => operationRegistry.register(op));
