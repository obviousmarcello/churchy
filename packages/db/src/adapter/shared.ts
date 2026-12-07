/**
 * Helpers shared by the workspace repositories (S4: people, teams, rooms, bookings, members).
 * They sit on top of the adapter base and add nothing that bypasses it.
 */
import { ContractError, isAnonymous, type Ctx } from "@churchy/contracts";
import type { Tx } from "../client";
import { requireUuid, type DbAdapterBase } from "./base";
import { pgErrorOf } from "./errors";

/**
 * A read of internal (staff-only) data: anonymous visitors get `empty` without a query (the ctx
 * is still validated), organization and platform contexts get `empty` from the base.
 */
export function staffRead<T>(
  base: DbAdapterBase,
  ctx: Ctx,
  empty: T,
  fn: (tx: Tx, tenantId: string) => Promise<T>,
): Promise<T> {
  return base.read(ctx, empty, isAnonymous(ctx) ? async () => empty : fn);
}

/** Distinct, lower-cased uuids of `ids`; a value that is not a uuid is `NOT_FOUND`. */
export function requireUuids(ids: readonly string[], entity: string): string[] {
  return [...new Set(ids.map((id) => requireUuid(id, entity)))];
}

/** `NOT_FOUND` unless `found` rows were returned for `expected` distinct ids of the tenant. */
export function expectAll(found: number, expected: number, entity: string): void {
  if (found !== expected) {
    throw new ContractError("NOT_FOUND", `${entity} not found`, { details: { entity } });
  }
}

/** True when `error` is a Postgres error with one of the SQLSTATEs (e.g. `23503` foreign key). */
export function isPgState(error: unknown, ...codes: string[]): boolean {
  const pg = pgErrorOf(error);
  return pg !== null && codes.includes(pg.code);
}
