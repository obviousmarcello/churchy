import { expect, it } from "vitest";
import type { MediaCreateInput } from "../../modules/media";
import { defineContractSuite, expectContractError, ids, uniq } from "../harness";

const pdf = (overrides: Partial<MediaCreateInput> = {}): MediaCreateInput => ({
  kind: "pdf",
  filename: "tuzvedelmi-szabalyzat.pdf",
  mimeType: "application/pdf",
  storageKey: `${uniq("doc")}/tuzvedelmi-szabalyzat.pdf`,
  bytes: 180_000,
  visibility: "private",
  ...overrides,
});

export const documentsContract = defineContractSuite("documents", (t) => {
  const folder = (name = uniq("Szabályzatok")) =>
    t.repo.upsertFolder(t.ctx.a, { name, description: "Fiktív minta" });
  const upload = async (
    folderId: string,
    title: string,
    searchText = "",
    media: Partial<MediaCreateInput> = {},
  ) => {
    const row = await t.need("media").create(t.ctx.a, pdf(media));
    return t.repo.createFile(t.ctx.a, {
      folderId,
      title,
      category: "policy",
      mediaId: row.id,
      searchText,
    });
  };

  it("keeps folders with their access list and refuses duplicate names", async () => {
    const created = await t.repo.upsertFolder(t.ctx.a, {
      name: "Munkaköri leírások",
      access: { everyone: false, roles: ["leader", "hrHandler"], teamIds: [] },
      restricted: true,
    });
    expect(created).toMatchObject({
      tenantId: t.env.tenantA,
      description: "",
      restricted: true,
      access: { everyone: false, roles: ["leader", "hrHandler"], teamIds: [] },
    });
    const renamed = await t.repo.upsertFolder(t.ctx.a, {
      id: created.id,
      name: "Munkaköri leírások 2",
    });
    expect(renamed.id).toBe(created.id);
    // An update without an access list falls back to the defaults, like a new folder.
    expect(renamed.access.everyone).toBe(true);
    expect(ids(await t.repo.listFolders(t.ctx.a))).toContain(created.id);
    await folder("Egyedi név");
    await expectContractError(t.repo.upsertFolder(t.ctx.a, { name: "egyedi név" }), "CONFLICT");
    await expectContractError(t.repo.upsertFolder(t.ctx.a, { name: " " }), "VALIDATION");
  });

  it("records files from private media and refuses public media", async () => {
    const f = await folder();
    const file = await upload(f.id, "Tűzvédelmi szabályzat", "A tűzoltó készülékek helye");
    expect(file).toMatchObject({
      folderId: f.id,
      category: "policy",
      filename: "tuzvedelmi-szabalyzat.pdf",
      mimeType: "application/pdf",
      bytes: 180_000,
    });
    expect((await t.repo.getFile(t.ctx.a, file.id))?.title).toBe("Tűzvédelmi szabályzat");
    const publicMedia = await t.need("media").create(t.ctx.a, pdf({ visibility: "public" }));
    await expectContractError(
      t.repo.createFile(t.ctx.a, { folderId: f.id, title: "Nyilvános", mediaId: publicMedia.id }),
      "VALIDATION",
    );
    await expectContractError(
      t.repo.createFile(t.ctx.a, { folderId: "nincs-ilyen", title: "X", mediaId: publicMedia.id }),
      "NOT_FOUND",
    );
  });

  it("moves, renames and deletes files; a folder with files cannot be deleted", async () => {
    const a = await folder();
    const b = await folder();
    const file = await upload(a.id, "Sablon");
    const moved = await t.repo.updateFile(t.ctx.a, file.id, {
      folderId: b.id,
      title: "Igazolás sablon",
      category: "template",
    });
    expect(moved).toMatchObject({ folderId: b.id, title: "Igazolás sablon", category: "template" });
    expect(ids(await t.repo.listFiles(t.ctx.a, { folderId: b.id }))).toEqual([file.id]);
    expect(await t.repo.listFiles(t.ctx.a, { folderId: a.id })).toEqual([]);
    expect(
      ids(await t.repo.listFiles(t.ctx.a, { category: "template", folderIds: [b.id] })),
    ).toEqual([file.id]);
    await expectContractError(t.repo.deleteFolder(t.ctx.a, b.id), "CONFLICT");
    await t.repo.deleteFile(t.ctx.a, file.id);
    await t.repo.deleteFolder(t.ctx.a, b.id);
    expect(await t.repo.getFolder(t.ctx.a, b.id)).toBeNull();
  });

  it("searches titles and extracted text, ignoring accents and case, in the allowed folders only", async () => {
    const open = await folder();
    const closed = await folder();
    const byTitle = await upload(open.id, "Tűzvédelmi szabályzat");
    const byText = await upload(
      open.id,
      "Házirend",
      "Az épületben a menekülési útvonal szabadon tartandó.",
    );
    const secret = await upload(closed.id, "Bérjegyzék", "menekülési segély és tűzvédelem");

    // Scoped to this test's folders: the database is shared with the other tests of the suite.
    const mine = [open.id, closed.id];
    const title = await t.repo.search(t.ctx.a, {
      text: "TUZVEDELMI szabalyzat",
      folderIds: mine,
    });
    expect(title.map((h) => [h.file.id, h.matchedIn])).toEqual([[byTitle.id, "title"]]);

    const text = await t.repo.search(t.ctx.a, { text: "menekulesi utvonal", folderIds: mine });
    expect(text).toHaveLength(1);
    expect(text[0]).toMatchObject({ matchedIn: "text" });
    expect(text[0]?.file.id).toBe(byText.id);
    expect(text[0]?.snippet).toContain("menekülési útvonal");

    // Both hit "tűzvédelem"; the folder filter keeps the closed folder out, also its text.
    const all = await t.repo.search(t.ctx.a, { text: "tuzvedelem" });
    expect(ids(all.map((h) => h.file))).toContain(secret.id);
    const limited = await t.repo.search(t.ctx.a, { text: "tuzvedelem", folderIds: [open.id] });
    expect(ids(limited.map((h) => h.file))).not.toContain(secret.id);
    expect(await t.repo.search(t.ctx.a, { text: "  " })).toEqual([]);
    expect(await t.repo.search(t.ctx.a, { text: "kutya", folderIds: [] })).toEqual([]);
  });

  it("ranks title matches before text matches", async () => {
    const f = await folder();
    const inText = await upload(f.id, "Házirend", "Az irodai munkarend itt olvasható.");
    const inTitle = await upload(f.id, "Munkarend", "");
    const hits = await t.repo.search(t.ctx.a, { text: "munkarend", folderIds: [f.id] });
    expect(hits.map((h) => h.file.id)).toEqual([inTitle.id, inText.id]);
  });

  it("never shows or changes tenant A's library to tenant B, visitors or dioceses", async () => {
    const f = await folder();
    const file = await upload(f.id, "Belső szabályzat", "titkos szöveg");
    for (const ctx of [t.ctx.b, t.ctx.anonA, t.ctx.org]) {
      expect(ids(await t.repo.listFolders(ctx))).not.toContain(f.id);
      expect(await t.repo.getFolder(ctx, f.id)).toBeNull();
      expect(await t.repo.getFile(ctx, file.id)).toBeNull();
      expect(await t.repo.listFiles(ctx)).toEqual([]);
      expect(await t.repo.search(ctx, { text: "titkos" })).toEqual([]);
    }
    await expectContractError(
      t.repo.upsertFolder(t.ctx.b, { id: f.id, name: "Idegen" }),
      "NOT_FOUND",
    );
    await expectContractError(t.repo.updateFile(t.ctx.b, file.id, { title: "X" }), "NOT_FOUND");
    await expectContractError(t.repo.deleteFile(t.ctx.b, file.id), "NOT_FOUND");
    await expectContractError(t.repo.deleteFolder(t.ctx.b, f.id), "NOT_FOUND");
    await expectContractError(t.repo.upsertFolder(t.ctx.anonA, { name: "Látogató" }), "FORBIDDEN");
    await expectContractError(t.repo.upsertFolder(t.ctx.org, { name: "Egyházmegye" }), "CONTEXT");
    // The media row of a file cannot be attached to another tenant's folder either.
    const other = await t.repo.upsertFolder(t.ctx.b, { name: uniq("B mappa") });
    const media = await t.need("media").create(t.ctx.a, pdf());
    await expectContractError(
      t.repo.createFile(t.ctx.b, { folderId: other.id, title: "Lopott", mediaId: media.id }),
      "NOT_FOUND",
    );
  });
});
