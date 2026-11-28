/**
 * Hook for after sign-up: the new church claims the anonymous draft the visitor prepared. The Auth
 * slice does not exist yet, so the only implementation is a no-op; the landing page already carries
 * the token to `/uj-egyhaz?piszkozat=<token>`. TODO(Auth slice): implement `DraftClaimer` so that a
 * signed-in new church owner turns the draft into a draft of their church (existing-church apply path).
 */
export interface DraftClaimRequest {
  /** The preview token from the URL. */
  readonly token: string;
  /** The church created at sign-up. */
  readonly tenantId: string;
}
export type DraftClaimResult = { readonly claimed: false; readonly reason: "not_implemented" };

export interface DraftClaimer {
  claim(request: DraftClaimRequest): Promise<DraftClaimResult>;
}

export class NoopDraftClaimer implements DraftClaimer {
  async claim(): Promise<DraftClaimResult> {
    return { claimed: false, reason: "not_implemented" };
  }
}

export const draftClaimer: DraftClaimer = new NoopDraftClaimer();
