/** The internal documents library (FR-507, D-79): folders with access lists and fictitious files. */
import type { DocCategory, DocFile, DocFolder, Media } from "@churchy/contracts";
import type { Build } from "./context";
import { PLACEHOLDER_PDF } from "./context";

interface FileSpec {
  readonly title: string;
  readonly category: DocCategory;
  readonly filename: string;
  readonly bytes: number;
  /** Text extracted from the PDF (the demo files are placeholders, so it is written by hand). */
  readonly text: string;
}

interface FolderSpec {
  readonly key: string;
  readonly name: string;
  readonly description: string;
  readonly access: DocFolder["access"] | "team";
  readonly restricted?: boolean;
  readonly files: readonly FileSpec[];
}

const FOLDERS: readonly FolderSpec[] = [
  {
    key: "szabalyzatok",
    name: "Szabályzatok",
    description: "Mindenkire vonatkozó házirendek és szabályzatok.",
    access: { everyone: true, roles: [], teamIds: [] },
    files: [
      {
        title: "Tűzvédelmi szabályzat",
        category: "policy",
        filename: "tuzvedelmi-szabalyzat.pdf",
        bytes: 184_320,
        text: "Tűzvédelmi szabályzat. Az épületben tilos nyílt lángot őrizetlenül hagyni. A tűzoltó készülékek a folyosókon és a sekrestyében találhatók, a menekülési útvonalat mindig szabadon kell tartani. Tűz esetén hívd a 112-t, majd hagyd el az épületet a jelölt kijáratokon.",
      },
      {
        title: "Házirend a közösségi termekhez",
        category: "policy",
        filename: "hazirend-termek.pdf",
        bytes: 96_256,
        text: "Házirend a közösségi termekhez. A termet a foglalás végén rendezetten kell átadni. A konyhát használat után ki kell takarítani, a világítást és a fűtést le kell kapcsolni. Rendezvény után a kulcsot az irodában kell leadni.",
      },
      {
        title: "Adatvédelmi tájékoztató munkatársaknak",
        category: "policy",
        filename: "adatvedelmi-tajekoztato.pdf",
        bytes: 128_900,
        text: "Adatvédelmi tájékoztató. A közösség tagjainak személyes adatait csak a szolgálathoz szükséges mértékben szabad kezelni. Névsort, telefonszámot és e-mail-címet nem adunk át kívülállónak, és nem küldünk nyilvános levelezőlistára.",
      },
    ],
  },
  {
    key: "munkakori",
    name: "Munkaköri leírások",
    description: "A munkatársak munkaköri leírásai; csak vezetők, HR és munkatársak látják.",
    access: { everyone: false, roles: ["leader", "employee", "hrHandler"], teamIds: [] },
    files: [
      {
        title: "Irodavezető munkaköri leírása",
        category: "job_description",
        filename: "irodavezeto-munkakori-leiras.pdf",
        bytes: 72_100,
        text: "Irodavezető munkaköri leírása. Feladatai: a telefonos és személyes ügyfélfogadás, a szentségi bejelentések és igazolások kezelése, a terembérlések nyilvántartása, a heti hirdetések összeállítása. A munkahelyi vezetője a plébános.",
      },
      {
        title: "Kántor munkaköri leírása",
        category: "job_description",
        filename: "kantor-munkakori-leiras.pdf",
        bytes: 68_400,
        text: "Kántor munkaköri leírása. Feladatai: a vasárnapi és ünnepi szertartások zenei szolgálata, az énekkar vezetése, a heti próbák megtartása, az énekrend előzetes egyeztetése a plébánossal.",
      },
    ],
  },
  {
    key: "sablonok",
    name: "Sablonok",
    description: "Levélminták, igazolások és űrlapok, amelyeket bárki felhasználhat.",
    access: { everyone: true, roles: [], teamIds: [] },
    files: [
      {
        title: "Igazolás sablon",
        category: "template",
        filename: "igazolas-sablon.pdf",
        bytes: 41_300,
        text: "Igazolás sablon. Igazoljuk, hogy a megnevezett személy a közösség szolgálatában részt vett. Kelt: helység, dátum. Aláírás, pecsét.",
      },
      {
        title: "Meghívó sablon",
        category: "template",
        filename: "meghivo-sablon.pdf",
        bytes: 52_800,
        text: "Meghívó sablon. Szeretettel hívunk az esemény megnevezése alkalmára. Időpont, helyszín, jelentkezési határidő. A részletekről az irodában kapsz felvilágosítást.",
      },
      {
        title: "Költségtérítési kérelem útmutató",
        category: "template",
        filename: "koltsegterites-utmutato.pdf",
        bytes: 38_700,
        text: "Költségtérítési kérelem útmutató. A számlát vagy bizonylatot csatold a kérelemhez. A térítés az igazolt összegig jár, a jóváhagyás után utaljuk.",
      },
    ],
  },
  {
    key: "zenei",
    name: "Zenei csoport anyagai",
    description: "A zenei szolgálat belső anyagai; csak a csapat tagjai látják.",
    access: "team",
    files: [
      {
        title: "Próbarend és szolgálati rend",
        category: "policy",
        filename: "probarend.pdf",
        bytes: 59_900,
        text: "Próbarend és szolgálati rend. A próba csütörtökönként este hétkor kezdődik. Szolgálat előtt fél órával mindenki a helyén van, a hangszerek behangolva. Elhárítás esetén jelezd a csapatvezetőnek.",
      },
    ],
  },
  {
    key: "szemelyi",
    name: "Személyi iratok",
    description:
      "Szerződések és személyi anyagok. Titkosított mappa: csak a HR-felelős látja, minden letöltés naplózva van.",
    access: { everyone: false, roles: ["hrHandler"], teamIds: [] },
    restricted: true,
    files: [
      {
        title: "Megbízási szerződés minta (fiktív)",
        category: "other",
        filename: "megbizasi-szerzodes-minta.pdf",
        bytes: 88_500,
        text: "Megbízási szerződés minta. A megbízó és a megbízott fiktív adatokkal kitöltött példány, bemutató célra. A díjazás összege és a teljesítés határideje a mellékletben szerepel.",
      },
    ],
  },
];

export function buildDocs(b: Build): void {
  const { c, ds, tid, k } = b;
  const uploader = b.personaUser.get("iroda") ?? null;
  const team =
    ds.teams.find((t) => t.tenantId === tid && t.kind === "music") ??
    ds.teams.find((t) => t.tenantId === tid);
  FOLDERS.forEach((spec, i) => {
    const folderId = `docf-${k}-${spec.key}`;
    const created = c.ago(120 - i * 9, "09:00");
    ds.docFolders.push({
      id: folderId,
      tenantId: tid,
      name: spec.name,
      description: spec.description,
      access:
        spec.access === "team"
          ? { everyone: false, roles: [], teamIds: team ? [team.id] : [] }
          : spec.access,
      restricted: spec.restricted ?? false,
      createdAt: created,
      updatedAt: created,
    });
    spec.files.forEach((file, j) => {
      const mediaId = `med-${k}-dok-${spec.key}-${j + 1}`;
      const at = c.ago(90 - i * 7 - j * 3, "10:30");
      const media: Media = {
        id: mediaId,
        tenantId: tid,
        kind: "pdf",
        filename: file.filename,
        mimeType: "application/pdf",
        storageKey: PLACEHOLDER_PDF,
        variants: [],
        width: null,
        height: null,
        bytes: file.bytes,
        alt: null,
        decorative: false,
        caption: "Bemutató helyőrző dokumentum — nem valódi tartalom.",
        peopleConsent: false,
        visibility: "private",
        uploadedBy: uploader,
        createdAt: at,
      };
      ds.media.push(media);
      const row: DocFile = {
        id: `docfile-${k}-${spec.key}-${j + 1}`,
        tenantId: tid,
        folderId,
        title: file.title,
        category: file.category,
        mediaId,
        filename: file.filename,
        mimeType: "application/pdf",
        bytes: file.bytes,
        searchText: file.text,
        uploadedBy: uploader,
        createdAt: at,
        updatedAt: at,
      };
      ds.docFiles.push(row);
    });
  });
}
