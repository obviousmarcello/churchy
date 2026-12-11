import { ALL_KEYS } from "../music";

export type KeyParse =
  | { ok: true; key: string; /** `B` in Hungarian notation was read as B♭. */ ambiguousB: boolean }
  | { ok: false };

const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, H: 11 };
const KEY = /^([A-H])(#|b|is|es|s)?(m|moll|dur|dúr)?$/i;

/**
 * A key as written in a Hungarian chart sheet or an English one → the stored English key
 * (`G`, `F#m`, `Bb`; L-11). Hungarian default notation: `H` is B, `B` is B♭ (`ambiguousB` flags
 * the bare `B`, which an English writer means as B). Accepts `Fisz`-style names (`Fis`, `Es`),
 * `♭`/`♯`, `-moll` / `-dúr` and the `m` suffix.
 */
export function parseKeyCell(raw: string): KeyParse {
  const text = raw
    .trim()
    .replace(/♭/g, "b")
    .replace(/♯/g, "#")
    .replace(/[\s-]+/g, "")
    .normalize("NFC");
  const m = KEY.exec(text);
  if (!m) return { ok: false };
  const letter = m[1]!.toUpperCase();
  const accidental = (m[2] ?? "").toLowerCase();
  const minor = /^m/i.test(m[3] ?? "");
  let semitone: number;
  let spelled: string;
  let ambiguousB = false;
  if (letter === "B") {
    if (accidental === "b") {
      semitone = 10;
      spelled = "Bb";
    } else if (accidental === "") {
      semitone = 10;
      spelled = "Bb";
      ambiguousB = true;
    } else if (accidental === "#" || accidental === "is") {
      semitone = 0;
      spelled = "C";
    } else {
      semitone = 9;
      spelled = "A";
    }
  } else {
    const base = SEMITONE[letter]!;
    const english = letter === "H" ? "B" : letter;
    const shift = accidental === "#" || accidental === "is" ? 1 : accidental === "" ? 0 : -1;
    semitone = (base + shift + 12) % 12;
    spelled = `${english}${shift === 1 ? "#" : shift === -1 ? "b" : ""}`;
  }
  const withMode = `${spelled}${minor ? "m" : ""}`;
  const key = ALL_KEYS.includes(withMode) ? withMode : ALL_KEYS[(minor ? 12 : 0) + semitone]!;
  return { ok: true, key, ambiguousB };
}
