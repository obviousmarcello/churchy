import { describe, expect, it } from "vitest";
import { extractPdfText } from "./docs-text";

/** A minimal one-page PDF with the text "Tuzvedelmi szabalyzat" (built by hand, offsets computed). */
function pdfWith(text: string): Uint8Array {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${`BT /F1 12 Tf 20 100 Td (${text}) Tj ET`.length}>>\nstream\nBT /F1 12 Tf 20 100 Td (${text}) Tj ET\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const o of offsets) out += `${String(o).padStart(10, "0")} 00000 n \n`;
  out += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

describe("extractPdfText", () => {
  it("reads the text of a PDF", async () => {
    expect(await extractPdfText(pdfWith("Tuzvedelmi szabalyzat"))).toContain(
      "Tuzvedelmi szabalyzat",
    );
  });

  it("returns an empty string for a file that is not a readable PDF", async () => {
    expect(await extractPdfText(new TextEncoder().encode("not a pdf"))).toBe("");
  });
});
