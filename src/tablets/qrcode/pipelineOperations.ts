/**
 * QR Code Pipeline Operations
 *
 * The tablet draws with qr-code-styling, which needs a DOM. Pipelines run in a
 * worker, so this uses the encoder underneath it and writes text or SVG.
 */

import qrcode from "qrcode-generator";
import { operationRegistry } from "../../services/pipeline/OperationRegistry";
import type { OperationDefinition } from "../../services/pipeline/types";
import { bytesToLatin1, utf8ToBytes } from "../../services/pipeline/bytes";

/** Blank modules scanners need around the code */
const QUIET_ZONE = 4;

function buildModules(text: string, level: ErrorCorrectionLevel): boolean[][] {
  const qr = qrcode(0, level);
  // One character per UTF-8 byte, because the encoder drops high code units
  qr.addData(bytesToLatin1(utf8ToBytes(text)), "Byte");
  try {
    qr.make();
  } catch {
    throw new Error("Input is too long for a QR code. Try a lower error correction level.");
  }
  const count = qr.getModuleCount();
  const size = count + QUIET_ZONE * 2;
  return Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => {
      const row = y - QUIET_ZONE;
      const col = x - QUIET_ZONE;
      return row >= 0 && col >= 0 && row < count && col < count && qr.isDark(row, col);
    }),
  );
}

/** Two rows per line, using half blocks. `drawDark` says which modules get ink. */
function toBlocks(modules: boolean[][], drawDark: boolean): string {
  const lines: string[] = [];
  for (let y = 0; y < modules.length; y += 2) {
    lines.push(
      modules[y]
        .map((dark, x) => {
          const top = dark === drawDark;
          const bottom = (modules[y + 1]?.[x] ?? false) === drawDark;
          return top && bottom ? "█" : top ? "▀" : bottom ? "▄" : " ";
        })
        .join(""),
    );
  }
  return lines.join("\n");
}

function toSvg(modules: boolean[][]): string {
  const size = modules.length;
  const path = modules
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size * 8}" height="${size * 8}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`
  );
}

export const qrCodeOperations: OperationDefinition[] = [
  {
    id: "qrcode.generate",
    name: "Generate QR Code",
    description: "Turn text or a link into a QR code, drawn with block characters or as SVG",
    categories: ["conversion", "utilities"],
    parameters: [
      {
        name: "output",
        label: "Output",
        type: "select",
        default: "blocks-dark",
        options: [
          { value: "blocks-dark", label: "Blocks (for a dark background)" },
          { value: "blocks-light", label: "Blocks (for a light background)" },
          { value: "svg", label: "SVG" },
        ],
      },
      {
        name: "errorCorrection",
        label: "Error Correction",
        type: "select",
        default: "M",
        options: [
          { value: "L", label: "Low (7%)" },
          { value: "M", label: "Medium (15%)" },
          { value: "Q", label: "Quartile (25%)" },
          { value: "H", label: "High (30%)" },
        ],
      },
    ],
    execute: (input, params) => {
      if (!input) return "";
      const modules = buildModules(input, (params.errorCorrection as ErrorCorrectionLevel) ?? "M");
      if (params.output === "svg") return toSvg(modules);
      return toBlocks(modules, params.output === "blocks-light");
    },
    keywords: ["qr", "qrcode", "barcode", "generate", "scan", "svg", "ascii"],
    source: "tablet",
  },
];

qrCodeOperations.forEach((op) => operationRegistry.register(op));
