import { describe, expect, it } from "vitest";
import { formatFileSize, isAllowedDocType, MAX_DOC_BYTES } from "./files";

describe("document files", () => {
  it("allows office, pdf, text and image files by extension, case-insensitively", () => {
    for (const name of ["a.pdf", "B.DOCX", "c.xlsx", "d.txt", "e.jpeg", "f.png"]) {
      expect(isAllowedDocType(name, ""), name).toBe(true);
    }
  });

  it("refuses executables, scripts and files without an extension", () => {
    for (const name of ["a.exe", "b.html", "c.js", "d.svg", "readme", "e.pdf.exe"]) {
      expect(isAllowedDocType(name, "application/pdf"), name).toBe(false);
    }
  });

  it("caps files at 10 MB", () => {
    expect(MAX_DOC_BYTES).toBe(10 * 1024 * 1024);
  });

  it("formats sizes with the Hungarian decimal comma", () => {
    expect(formatFileSize(512)).toBe("512 B");
    expect(formatFileSize(184_320)).toBe("180 KB");
    expect(formatFileSize(1_363_149)).toBe("1,3 MB");
  });
});
