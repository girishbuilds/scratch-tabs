import React from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import JSZip from "jszip";
import { CodeGenerationModal } from "../CodeGenerationModal";
import {
  buildTypeScriptTabs,
  generateTypeScriptInterfaces,
} from "../../../utils/generateTypeScriptInterfaces";

jest.mock("@monaco-editor/react", () => ({ Editor: () => null }));
jest.mock("../../../../../stores/workspaceStore", () => ({
  useWorkspaceStore: () => ({ activeWorkspaceId: "workspace" }),
}));
jest.mock("../../../../../stores/themeStore", () => ({
  useThemeStore: () => ({ isDarkMode: true }),
}));
jest.mock("../../../../../components/Modals/BaseModal", () => ({
  BaseModal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

const javaTab = (title: string) => ({
  id: title,
  title,
  content: `public class ${title} {}`,
  language: "java",
});

// jsdom has no crypto.randomUUID
let nextId = 0;
Object.defineProperty(globalThis.crypto, "randomUUID", { value: () => `id-${nextId++}`, configurable: true });

describe("CodeGenerationModal download all", () => {
  let downloads: { name: string; blob: Blob }[];

  beforeEach(() => {
    downloads = [];
    let pending: Blob;
    URL.createObjectURL = jest.fn((blob: Blob) => {
      pending = blob;
      return "blob:mock";
    });
    URL.revokeObjectURL = jest.fn();
    jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      downloads.push({ name: this.download, blob: pending });
    });
  });

  afterEach(() => jest.restoreAllMocks());

  const downloadAll = async () => {
    fireEvent.click(screen.getByRole("button", { name: /download all/i }));
    await waitFor(() => expect(downloads).toHaveLength(1));
    const zip = await JSZip.loadAsync(downloads[0].blob);
    return { name: downloads[0].name, zip };
  };

  it("downloads every generated class as its own file in one zip", async () => {
    render(<CodeGenerationModal tabs={[javaTab("Root"), javaTab("Customer")]} onClose={jest.fn()} addTab={jest.fn()} />);

    const { name, zip } = await downloadAll();

    expect(name).toBe("generated-java.zip");
    expect(Object.keys(zip.files).sort()).toEqual(["Customer.java", "Root.java"]);
    expect(await zip.file("Customer.java")!.async("string")).toBe("public class Customer {}");
  });

  it("leaves out the combined TypeScript tab", async () => {
    const tabs = buildTypeScriptTabs(generateTypeScriptInterfaces({ customer: { name: "Ada" } }));
    expect(tabs[0].title).toBe("All");
    render(<CodeGenerationModal tabs={tabs} onClose={jest.fn()} addTab={jest.fn()} />);

    const { zip } = await downloadAll();

    expect(Object.keys(zip.files).sort()).toEqual(["Customer.ts", "Root.ts"]);
  });

  it("keeps both files when two classes share a name", async () => {
    const tabs = [javaTab("Item"), { ...javaTab("Item"), id: "second", content: "second" }];
    render(<CodeGenerationModal tabs={tabs} onClose={jest.fn()} addTab={jest.fn()} />);

    const { zip } = await downloadAll();

    expect(Object.keys(zip.files).sort()).toEqual(["Item.java", "Item_2.java"]);
  });

  it("is not offered when there is only one file", () => {
    render(<CodeGenerationModal tabs={[javaTab("Root")]} onClose={jest.fn()} addTab={jest.fn()} />);

    expect(screen.queryByRole("button", { name: /download all/i })).not.toBeInTheDocument();
  });
});
