export interface MagicBytesResult {
  type: string;
  mime: string;
  extension: string;
}

interface Signature {
  magic: number[];
  offset: number;
  type: string;
  mime: string;
  extension: string;
}

// Ordered by specificity — longer/more-unique signatures first
const SIGNATURES: Signature[] = [
  { magic: [0x89, 0x48, 0x44, 0x46, 0x0D, 0x0A, 0x1A, 0x0A], offset: 0, type: "HDF5 Data File", mime: "application/x-hdf", extension: "h5" },
  { magic: [0xFD, 0x37, 0x7A, 0x58, 0x5A, 0x00], offset: 0, type: "XZ Archive", mime: "application/x-xz", extension: "xz" },
  { magic: [0x37, 0x7A, 0xBC, 0xAF, 0x27, 0x1C], offset: 0, type: "7-Zip Archive", mime: "application/x-7z-compressed", extension: "7z" },
  { magic: [0x52, 0x61, 0x72, 0x21, 0x1A, 0x07], offset: 0, type: "RAR Archive", mime: "application/x-rar-compressed", extension: "rar" },
  { magic: [0x53, 0x51, 0x4C, 0x69, 0x74, 0x65], offset: 0, type: "SQLite Database", mime: "application/x-sqlite3", extension: "db" },
  { magic: [0x89, 0x50, 0x4E, 0x47], offset: 0, type: "PNG Image", mime: "image/png", extension: "png" },
  { magic: [0x47, 0x49, 0x46, 0x38], offset: 0, type: "GIF Image", mime: "image/gif", extension: "gif" },
  { magic: [0x25, 0x50, 0x44, 0x46], offset: 0, type: "PDF Document", mime: "application/pdf", extension: "pdf" },
  { magic: [0x50, 0x4B, 0x05, 0x06], offset: 0, type: "ZIP Archive (empty)", mime: "application/zip", extension: "zip" },
  { magic: [0x50, 0x4B, 0x03, 0x04], offset: 0, type: "ZIP Archive", mime: "application/zip", extension: "zip" },
  { magic: [0x7F, 0x45, 0x4C, 0x46], offset: 0, type: "ELF Executable/Library", mime: "application/x-elf", extension: "elf" },
  { magic: [0xFE, 0xED, 0xFA, 0xCF], offset: 0, type: "Mach-O 64-bit", mime: "application/x-mach-binary", extension: "macho" },
  { magic: [0xFE, 0xED, 0xFA, 0xCE], offset: 0, type: "Mach-O 32-bit", mime: "application/x-mach-binary", extension: "macho" },
  { magic: [0xCF, 0xFA, 0xED, 0xFE], offset: 0, type: "Mach-O 64-bit (LE)", mime: "application/x-mach-binary", extension: "macho" },
  { magic: [0xCE, 0xFA, 0xED, 0xFE], offset: 0, type: "Mach-O 32-bit (LE)", mime: "application/x-mach-binary", extension: "macho" },
  { magic: [0xD0, 0xCF, 0x11, 0xE0], offset: 0, type: "MS Office (OLE2)", mime: "application/msword", extension: "doc" },
  { magic: [0x38, 0x42, 0x50, 0x53], offset: 0, type: "Photoshop Document", mime: "image/vnd.adobe.photoshop", extension: "psd" },
  { magic: [0x1A, 0x45, 0xDF, 0xA3], offset: 0, type: "WebM/MKV Video", mime: "video/webm", extension: "webm" },
  { magic: [0x4F, 0x67, 0x67, 0x53], offset: 0, type: "OGG Audio/Video", mime: "application/ogg", extension: "ogg" },
  { magic: [0x49, 0x44, 0x33], offset: 0, type: "MP3 Audio (ID3)", mime: "audio/mpeg", extension: "mp3" },
  { magic: [0x42, 0x5A, 0x68], offset: 0, type: "BZip2 Archive", mime: "application/x-bzip2", extension: "bz2" },
  { magic: [0x1F, 0x8B], offset: 0, type: "GZip Archive", mime: "application/gzip", extension: "gz" },
  { magic: [0xFF, 0xD8, 0xFF], offset: 0, type: "JPEG Image", mime: "image/jpeg", extension: "jpg" },
  { magic: [0x4D, 0x5A], offset: 0, type: "PE Executable (Windows)", mime: "application/x-msdownload", extension: "exe" },
  { magic: [0xFF, 0xFB], offset: 0, type: "MP3 Audio", mime: "audio/mpeg", extension: "mp3" },
  { magic: [0x75, 0x73, 0x74, 0x61, 0x72], offset: 257, type: "TAR Archive", mime: "application/x-tar", extension: "tar" },
  { magic: [0x00, 0x61, 0x73, 0x6D], offset: 0, type: "WebAssembly Module", mime: "application/wasm", extension: "wasm" },
  { magic: [0x28, 0xB5, 0x2F, 0xFD], offset: 0, type: "Zstandard Archive", mime: "application/zstd", extension: "zst" },
  { magic: [0x49, 0x49, 0x2A, 0x00], offset: 0, type: "TIFF Image", mime: "image/tiff", extension: "tif" },
  { magic: [0x4D, 0x4D, 0x00, 0x2A], offset: 0, type: "TIFF Image", mime: "image/tiff", extension: "tif" },
  { magic: [0x4F, 0x54, 0x54, 0x4F], offset: 0, type: "OpenType Font", mime: "font/otf", extension: "otf" },
  { magic: [0x77, 0x4F, 0x46, 0x46], offset: 0, type: "WOFF Font", mime: "font/woff", extension: "woff" },
  { magic: [0x77, 0x4F, 0x46, 0x32], offset: 0, type: "WOFF2 Font", mime: "font/woff2", extension: "woff2" },
  { magic: [0x00, 0x01, 0x00, 0x00, 0x00], offset: 0, type: "TrueType Font", mime: "font/ttf", extension: "ttf" },
  { magic: [0x57, 0x45, 0x42, 0x50], offset: 8, type: "WebP Image", mime: "image/webp", extension: "webp" },
  { magic: [0x41, 0x56, 0x49, 0x20], offset: 8, type: "AVI Video", mime: "video/x-msvideo", extension: "avi" },
  { magic: [0x57, 0x41, 0x56, 0x45], offset: 8, type: "WAV Audio", mime: "audio/wav", extension: "wav" },
];

const MP4: MagicBytesResult = { type: "MP4 Video", mime: "video/mp4", extension: "mp4" };
const HEIC: MagicBytesResult = { type: "HEIC Image", mime: "image/heic", extension: "heic" };
const AVIF: MagicBytesResult = { type: "AVIF Image", mime: "image/avif", extension: "avif" };

/** Formats built on the MP4 container, by the brand that follows "ftyp" */
const FTYP_BRANDS: Record<string, MagicBytesResult> = {
  heic: HEIC, heix: HEIC, hevc: HEIC, hevx: HEIC, heim: HEIC, heis: HEIC, mif1: HEIC, msf1: HEIC,
  avif: AVIF, avis: AVIF,
  "qt  ": { type: "QuickTime Video", mime: "video/quicktime", extension: "mov" },
  "M4A ": { type: "M4A Audio", mime: "audio/mp4", extension: "m4a" },
  "M4B ": { type: "M4A Audio", mime: "audio/mp4", extension: "m4b" },
};

/** Formats that need more than a fixed run of bytes */
function detectByContent(bytes: Uint8Array): MagicBytesResult | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));

  if (bytes.length >= 8 && text(4, 8) === "ftyp") {
    const brand = text(8, 12);
    // "mif1" is any HEIF image, so an avif brand further on decides
    if (brand === "mif1" && /avif/.test(text(16, 48))) return AVIF;
    return FTYP_BRANDS[brand] ?? MP4;
  }

  if (text(0, 4) === "\xca\xfe\xba\xbe") {
    // Next comes the number of architectures in Mach-O, and in Java the
    // version, which has never been below 45
    const next = bytes.length >= 8 ? bytes[7] + bytes[6] * 256 : 45;
    return next < 45
      ? { type: "Mach-O Universal Binary", mime: "application/x-mach-binary", extension: "macho" }
      : { type: "Java Class File", mime: "application/java-vm", extension: "class" };
  }

  // "BM" also starts ordinary words, so check that the reserved bytes are zero
  if (text(0, 2) === "BM" && bytes.length >= 14 && text(6, 10) === "\0\0\0\0") {
    return { type: "BMP Image", mime: "image/bmp", extension: "bmp" };
  }

  if (text(0, 2) === "\xff\xfe" || text(0, 2) === "\xfe\xff") {
    return { type: "Text (UTF-16)", mime: "text/plain", extension: "txt" };
  }
  return null;
}

export function detectMagicBytes(bytes: Uint8Array): MagicBytesResult | null {
  if (bytes.length < 2) return null;

  for (const sig of SIGNATURES) {
    if (bytes.length < sig.offset + sig.magic.length) continue;
    const match = sig.magic.every((b, i) => bytes[sig.offset + i] === b);
    if (match) {
      return { type: sig.type, mime: sig.mime, extension: sig.extension };
    }
  }

  return detectByContent(bytes);
}
