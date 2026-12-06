/**
 * Demo content of the internal notice board (*Belső hírek*, D-80) per church: everything is
 * fictitious. Authors are demo personas or the leaders of the addressed teams; the dates are
 * days ago, so the board always looks current.
 */
import type { WorkspaceRole } from "@churchy/contracts";
import type { Persona } from "../types";

export interface BoardPostSpec {
  title: string;
  /** Paragraphs of the body. */
  paragraphs: string[];
  /** Bullet list after the paragraphs. */
  bullets?: string[];
  audience: { everyone?: boolean; roles?: WorkspaceRole[]; teams?: string[] };
  status: "draft" | "published" | "archived";
  /** Persona that wrote it, or `teamLeader`: the leader of the first addressed team. */
  by: Persona | "teamLeader";
  /** Published this many days ago (published and archived posts). */
  daysAgo?: number;
  /** The people addressed must press *Elolvastam*. */
  confirm?: boolean;
  /** Share of the recipients that have read it (0–1); the persona `onkentes` is never among them. */
  read?: number;
}

export const BOARD_SPECS: Record<string, BoardPostSpec[]> = {
  szenttivadar: [
    {
      title: "Új menekülési terv a plébániaépületben",
      paragraphs: [
        "A tűzvédelmi szemle után frissült az épület menekülési terve. Kérünk, hogy mindenki nézze át a saját területét érintő változásokat.",
        "Az új tervet kinyomtatva kifüggesztettük a folyosón és a sekrestyében. A kijáratok előtt a folyosót mindig szabadon kell hagyni.",
      ],
      bullets: [
        "A kórusterem tartalék kijárata a belső udvar felé nyílik.",
        "A gyülekezési pont a templom előtti tér, a lépcső mellett.",
        "A hangtechnikai szekrény előtt nem tárolhatunk semmit.",
      ],
      audience: { everyone: true },
      status: "published",
      by: "vezeto",
      daysAgo: 2,
      confirm: true,
      read: 0.6,
    },
    {
      title: "Ministránsgyűlés szombaton",
      paragraphs: [
        "Szombaton 10 órától gyűlést tartunk a ministránsoknak a plébániai teremben. Átbeszéljük az adventi rendet és az új beosztást.",
        "Aki nem tud jönni, szóljon nekem előre.",
      ],
      audience: { teams: ["ministransok"] },
      status: "published",
      by: "teamLeader",
      daysAgo: 4,
      read: 0.7,
    },
    {
      title: "Őszi nagytakarítás: jelentkezz!",
      paragraphs: [
        "Jövő szombaton délelőtt nagytakarítást tartunk a templomban és a kertben. Minden segítő kezet szívesen látunk.",
        "Kesztyűt és szemeteszsákot biztosítunk, a söprűket és gereblyéket hozzatok magatokkal, ha tudtok.",
      ],
      audience: { roles: ["volunteer"] },
      status: "published",
      by: "iroda",
      daysAgo: 6,
      read: 0.5,
    },
    {
      title: "Az irodai nyitvatartás változása az ünnepek alatt",
      paragraphs: [
        "Az ünnepi hetekben az iroda csak délelőtt tart nyitva. A pontos időpontokat később közöljük.",
      ],
      audience: { everyone: true },
      status: "draft",
      by: "vezeto",
    },
    {
      title: "Téli fűtési rend",
      paragraphs: [
        "A templom fűtését a szentmisék előtt két órával kapcsoljuk be. A plébániai termek fűtését mindenki maga szabályozza, de távozáskor kérjük lejjebb venni.",
      ],
      audience: { everyone: true },
      status: "archived",
      by: "vezeto",
      daysAgo: 40,
      read: 0.9,
    },
  ],
  reformatus: [
    {
      title: "Presbiteri gyűlés napirendje",
      paragraphs: [
        "A következő presbiteri gyűlést csütörtökön tartjuk. A napirendi pontok közül kérünk mindenkit, hogy az egyházközségi költségvetést előre olvassa át.",
      ],
      bullets: [
        "Az adventi alkalmak rendje",
        "A harangláb javítása",
        "Az ifjúsági szolgálat beszámolója",
      ],
      audience: { teams: ["presbiteri"] },
      status: "published",
      by: "teamLeader",
      daysAgo: 3,
      confirm: true,
      read: 0.75,
    },
    {
      title: "Új vetítő a gyülekezeti teremben",
      paragraphs: [
        "A gyülekezeti terem új vetítőjét a technikai csoport beüzemelte. A távirányító a technikai szekrényben van, kérjük, használat után oda tegyétek vissza.",
        "Az első tanfolyam a vasárnapi alkalom után lesz, mindenki jöhet, aki szeretné megtanulni a kezelését.",
      ],
      audience: { everyone: true },
      status: "published",
      by: "iroda",
      daysAgo: 5,
      read: 0.55,
    },
    {
      title: "Gyermek-istentisztelet: tavaszi tematika",
      paragraphs: [
        "Elkészült a gyermek-istentiszteleti csoport tavaszi tematikája. Kérjük a vezetőket, hogy a beosztás mellett a témákat is nézzék át.",
      ],
      audience: { teams: ["gyermek"] },
      status: "draft",
      by: "teamLeader",
    },
    {
      title: "Önkéntes köszönő délután",
      paragraphs: [
        "Szeretnénk megköszönni az önkénteseink éves munkáját. Szeretettel hívunk mindenkit a köszönő délutánra a gyülekezeti terembe.",
      ],
      audience: { roles: ["volunteer", "employee"] },
      status: "archived",
      by: "vezeto",
      daysAgo: 35,
      read: 0.8,
    },
  ],
  baptista: [
    {
      title: "Az adventi alkalmak rendje",
      paragraphs: [
        "Elkészült az adventi alkalmak rendje. Az alkalmak vasárnap délelőtt kezdődnek, a gyertyagyújtást a családok vállalták.",
        "Kérjük a csoportvezetőket, hogy a saját csoportjuk programját egyeztessék az irodával.",
      ],
      bullets: [
        "Advent 1. vasárnapja: hálaadó alkalom",
        "Advent 2. vasárnapja: gyermekek szolgálata",
        "Advent 3. vasárnapja: ifjúsági alkalom",
      ],
      audience: { everyone: true },
      status: "published",
      by: "vezeto",
      daysAgo: 1,
      confirm: true,
      read: 0.5,
    },
    {
      title: "Fogadócsoport: új ajtónyitási rend",
      paragraphs: [
        "A hideg idő miatt a vasárnapi alkalom előtt egy órával nyitjuk az épületet. A fogadócsoport tagjai már akkor érkezzenek, hogy az ajtóban melegen várhassuk a vendégeket.",
      ],
      audience: { teams: ["fogado"] },
      status: "published",
      by: "teamLeader",
      daysAgo: 3,
      read: 0.65,
    },
    {
      title: "Hang- és vetítéstechnika: szolgálati megbeszélés",
      paragraphs: [
        "Megbeszélést tartunk az adventi alkalmak technikai terveiről. A pontos időpontot egyeztetjük a csoport tagjaival.",
      ],
      audience: { teams: ["technika"] },
      status: "published",
      by: "teamLeader",
      daysAgo: 7,
      read: 0.4,
    },
    {
      title: "Az őszi gyülekezeti hétvége tapasztalatai",
      paragraphs: [
        "Köszönjük mindenkinek, aki részt vett a gyülekezeti hétvégén. A visszajelzéseket összegyűjtöttük, a tanulságokat a következő szervezésnél figyelembe vesszük.",
      ],
      audience: { everyone: true },
      status: "archived",
      by: "vezeto",
      daysAgo: 38,
      read: 0.85,
    },
    {
      title: "Karácsonyi önkéntes beosztás: tervezet",
      paragraphs: [
        "A karácsonyi alkalmak beosztásának első tervezete elkészült. Véglegesítés előtt még módosítható.",
      ],
      audience: { roles: ["volunteer"] },
      status: "draft",
      by: "iroda",
    },
  ],
};
