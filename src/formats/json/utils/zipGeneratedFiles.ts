import JSZip from "jszip";

export interface GeneratedFile {
  title: string;
  content: string;
  language: string;
  /** A view that repeats the other files in one, so it is left out of downloads. */
  isCombined?: boolean;
}

const EXTENSIONS: Record<string, string> = {
  typescript: "ts",
  java: "java",
  python: "py",
  go: "go",
  csharp: "cs",
  yaml: "yaml",
  xml: "xml",
  json: "json",
};

export function individualFiles<T extends GeneratedFile>(files: T[]): T[] {
  return files.filter((file) => !file.isCombined);
}

export async function zipGeneratedFiles(files: GeneratedFile[]): Promise<Blob> {
  const zip = new JSZip();
  const used = new Set<string>();

  individualFiles(files).forEach((file) => {
    const base = file.title.replace(/[^\w.-]+/g, "_") || "file";
    const extension = EXTENSIONS[file.language] ?? "txt";
    let name = `${base}.${extension}`;
    for (let copy = 2; used.has(name.toLowerCase()); copy++) {
      name = `${base}_${copy}.${extension}`;
    }
    used.add(name.toLowerCase());
    zip.file(name, file.content);
  });

  return zip.generateAsync({ type: "blob" });
}

export async function downloadGeneratedFiles(files: GeneratedFile[]): Promise<void> {
  const blob = await zipGeneratedFiles(files);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `generated-${individualFiles(files)[0]?.language ?? "files"}.zip`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
