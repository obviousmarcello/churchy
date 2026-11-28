import { SiteDraftSchema, type SiteDraft } from "../draft-schema";

/** Anonymous drafts, looked up by the hash of their URL token only. */
export interface PublicDraftStore {
  create(draft: SiteDraft, owner: { tokenHash: string; ipHash: string }): Promise<{ id: string }>;
  getByTokenHash(tokenHash: string, now?: Date): Promise<SiteDraft | null>;
}

export class MemoryPublicDraftStore implements PublicDraftStore {
  private readonly rows = new Map<string, { id: string; draft: SiteDraft }>();
  private n = 0;

  async create(draft: SiteDraft, owner: { tokenHash: string }): Promise<{ id: string }> {
    const id = `public-${++this.n}`;
    this.rows.set(owner.tokenHash, { id, draft: SiteDraftSchema.parse(draft) });
    return { id };
  }

  async getByTokenHash(tokenHash: string, now: Date = new Date()): Promise<SiteDraft | null> {
    const row = this.rows.get(tokenHash);
    if (!row || new Date(row.draft.meta.expiresAt) <= now) return null;
    return row.draft;
  }
}
