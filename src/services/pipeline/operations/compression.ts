import { OperationDefinition, ExecutionContext } from "../types";
import {
    type Bytes,
    base64ToBytes,
    bytesToBase64,
    bytesToLatin1,
    bytesToOutput,
    inputToBytes,
    rawInputToBytes,
} from "../bytes";

type StreamPair = { readable: ReadableStream; writable: WritableStream };

async function pumpBytes(stream: StreamPair, bytes: Bytes): Promise<Bytes> {
    const writer = stream.writable.getWriter();
    // Bad data rejects these as well as the read below. The read reports it, so
    // swallow them here to avoid unhandled rejections.
    Promise.resolve(writer.write(bytes)).catch(() => {});
    Promise.resolve(writer.close()).catch(() => {});
    return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

/** Compress the input, returning Base64 or raw bytes as the user asked. */
async function compress(
    format: string,
    input: string,
    params: Record<string, unknown>,
    context: ExecutionContext,
): Promise<string> {
    if (!input) return "";
    // "br" is not in TypeScript's CompressionFormat, but modern browsers support it
    if (typeof CompressionStream === "undefined") {
        throw new Error("CompressionStream API not supported in this environment");
    }
    let bytes: Bytes;
    try {
        bytes = await pumpBytes(
            new CompressionStream(format as CompressionFormat),
            inputToBytes(input, context),
        );
    } catch (e) {
        throw new Error(`${format === "br" ? "Brotli compression" : "Compression"} failed: ` + (e as Error).message);
    }
    if (params.outputEncoding === "latin1") {
        context?.setOutputBytes?.(bytes);
        return bytesToLatin1(bytes);
    }
    return bytesToBase64(bytes);
}

/** Decompress Base64 or raw input, passing the exact bytes to the next step. */
async function decompress(
    format: string,
    input: string,
    params: Record<string, unknown>,
    context: ExecutionContext,
): Promise<string> {
    if (!input) return "";
    if (typeof DecompressionStream === "undefined") {
        throw new Error("DecompressionStream API not supported in this environment");
    }
    const bytes =
        params.inputEncoding === "latin1" ? rawInputToBytes(input, context) : base64ToBytes(input);
    let output: Bytes;
    try {
        output = await pumpBytes(new DecompressionStream(format as CompressionFormat), bytes);
    } catch (e) {
        throw new Error(`${format === "br" ? "Brotli decompression" : "Decompression"} failed: ` + (e as Error).message);
    }
    return bytesToOutput(output, context);
}

/**
 * Compression Pipeline Operations
 *
 * Operations for compressing and decompressing data.
 * Leverages the Compression Streams API.
 */
export const compressionOperations: OperationDefinition[] = [
    {
        id: "compression.gzip",
        name: "Gzip",
        description: "Compress data using GZIP",
        categories: ["compression"],
        parameters: [
            {
                name: "outputEncoding",
                label: "Output Encoding",
                type: "select",
                default: "base64",
                options: [
                    { value: "base64", label: "Base64" },
                    { value: "latin1", label: "Raw String (Latin-1)" }
                ]
            }
        ],
        execute: (input, params, context) => compress("gzip", input, params, context),
        keywords: ["gzip", "compress", "zip", "deflate"],
        source: "core",
    },
    {
        id: "compression.gunzip",
        name: "Gunzip",
        description: "Decompress GZIP data (Base64 input recommended)",
        categories: ["compression"],
        parameters: [
            {
                name: "inputEncoding",
                label: "Input Encoding",
                type: "select",
                default: "base64",
                options: [{ value: "base64", label: "Base64" }, { value: "latin1", label: "Raw String" }]
            }
        ],
        execute: (input, params, context) => decompress("gzip", input, params, context),
        keywords: ["gunzip", "gzip", "decompress", "unzip", "inflate"],
        source: "core",
    },
    {
        id: "compression.deflate",
        name: "Raw Deflate",
        description: "Compress data using Raw Deflate (no header/checksum)",
        categories: ["compression"],
        parameters: [
            {
                name: "outputEncoding",
                label: "Output Encoding",
                type: "select",
                default: "base64",
                options: [
                    { value: "base64", label: "Base64" },
                    { value: "latin1", label: "Raw String (Latin-1)" }
                ]
            }
        ],
        execute: (input, params, context) => compress("deflate-raw", input, params, context),
        keywords: ["deflate", "compress", "raw", "inflate"],
        source: "core",
    },
    {
        id: "compression.inflate",
        name: "Raw Inflate",
        description: "Decompress Raw Deflate data (Base64 input)",
        categories: ["compression"],
        parameters: [
            {
                name: "inputEncoding",
                label: "Input Encoding",
                type: "select",
                default: "base64",
                options: [
                    { value: "base64", label: "Base64" },
                    { value: "latin1", label: "Raw String" }
                ]
            }
        ],
        execute: (input, params, context) => decompress("deflate-raw", input, params, context),
        keywords: ["deflate", "inflate", "decompress", "raw"],
        source: "core",
    },
    {
        id: "compression.zlib",
        name: "Zlib Deflate",
        description: "Compress data using Zlib (Deflate with zlib header)",
        categories: ["compression"],
        parameters: [
            {
                name: "outputEncoding",
                label: "Output Encoding",
                type: "select",
                default: "base64",
                options: [
                    { value: "base64", label: "Base64" },
                    { value: "latin1", label: "Raw String (Latin-1)" }
                ]
            }
        ],
        execute: (input, params, context) => compress("deflate", input, params, context),
        keywords: ["zlib", "compress", "deflate"],
        source: "core",
    },
    {
        id: "compression.unzlib",
        name: "Zlib Inflate",
        description: "Decompress Zlib-compressed data (Base64 input)",
        categories: ["compression"],
        parameters: [
            {
                name: "inputEncoding",
                label: "Input Encoding",
                type: "select",
                default: "base64",
                options: [
                    { value: "base64", label: "Base64" },
                    { value: "latin1", label: "Raw String" }
                ]
            }
        ],
        execute: (input, params, context) => decompress("deflate", input, params, context),
        keywords: ["zlib", "inflate", "decompress", "deflate"],
        source: "core",
    },
    {
        id: "compression.brotli",
        name: "Brotli Compress",
        description: "Compress data using Brotli (browser-native: Chrome 80+, Firefox 115+, Safari 17+)",
        categories: ["compression"],
        parameters: [
            {
                name: "outputEncoding",
                label: "Output Encoding",
                type: "select",
                default: "base64",
                options: [
                    { value: "base64", label: "Base64" },
                    { value: "latin1", label: "Raw String (Latin-1)" }
                ]
            }
        ],
        execute: (input, params, context) => compress("br", input, params, context),
        keywords: ["brotli", "br", "compress", "web", "http"],
        source: "core",
    },
    {
        id: "compression.unbrotli",
        name: "Brotli Decompress",
        description: "Decompress Brotli-compressed data (Base64 input)",
        categories: ["compression"],
        parameters: [
            {
                name: "inputEncoding",
                label: "Input Encoding",
                type: "select",
                default: "base64",
                options: [
                    { value: "base64", label: "Base64" },
                    { value: "latin1", label: "Raw String" }
                ]
            }
        ],
        execute: (input, params, context) => decompress("br", input, params, context),
        keywords: ["brotli", "br", "decompress", "web", "http"],
        source: "core",
    },
];

// Self-register all operations
import { operationRegistry } from "../OperationRegistry";
compressionOperations.forEach(op => operationRegistry.register(op));
