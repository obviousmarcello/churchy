/**
 * Text of a PDF for the library's full-text search (D-79). Runs on the server at upload time with
 * the pdf.js that the music module bundles; a file that cannot be read (scanned, encrypted,
 * damaged) simply has no searchable text: the title still finds it.
 */

/** Most text kept per file; the rest is cut (500 000 characters is far beyond a policy). */
export const MAX_TEXT = 400_000;

export async function extractPdfText(data: Uint8Array): Promise<string> {
  try {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({
      data: new Uint8Array(data),
      useSystemFonts: false,
      disableFontFace: true,
      verbosity: 0,
    });
    const doc = await task.promise;
    const parts: string[] = [];
    let length = 0;
    for (let n = 1; n <= doc.numPages && length < MAX_TEXT; n++) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) => ("str" in item ? item.str : ""))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      parts.push(text);
      length += text.length;
    }
    void task.destroy();
    return parts.join("\n").slice(0, MAX_TEXT);
  } catch {
    return "";
  }
}
