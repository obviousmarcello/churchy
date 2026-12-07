/**
 * DB adapter of module `hr` (`HrRepo`, FR-901…907, D-71…D-74, D-84, D-85, SDD §8.3, §25): HR
 * categories, tickets, messages and approvals, the anonymous channel and the diocesan (delegated)
 * access.
 *
 * Special-category data (C-03, §25.1). A ticket's subject and form data, the handover record,
 * every message body and every approval comment are stored only as ciphertext (`*_enc`,
 * AES-256-GCM under the PARISH's tenant data key, D-30 `PayloadEncryptor`). Without a configured
 * encryptor every method that needs one fails with a configuration error: plaintext never reaches
 * those columns. Categories hold configuration only (field definitions, handlers, chains) and stay
 * plain.
 *
 * - **Contexts (SDD §25.7).** A tenant ctx works on its own rows. An organization ctx reaches
 *   tickets, messages, approvals and categories ONLY through the diocesan RLS branch (migration
 *   0037: actively linked parish + delegated category, never a confidential one) and absences of
 *   linked parishes read-only; whatever the database does not show it simply does not get
 *   (`NOT_FOUND` on writes). Anonymous and platform contexts get nothing. The queries filter by
 *   tenant (tenant ctx) or by `confidential = false` (org ctx) explicitly as well; RLS is the
 *   second wall.
 * - **Decryption happens after the policy check and after the log write**, never inside the
 *   transaction (the encryptor takes its own connection for the key rows).
 * - **Every read is access-logged** (`access_log`, NFR-17, entity `hr_ticket`): one row per ticket
 *   returned by `getTicket` / `listTickets`, one per thread read (`listMessages`, `listApprovals`),
 *   and one per change, written in the SAME transaction, so a read that cannot be logged does not
 *   happen. A diocesan read or action is written into the PARISH's log with the organization in
 *   `detail.orgId` (D-85 AC3). Rows hold ids and facts, never content.
 * - **Anonymous mode (§25.4).** No requester identity is stored. The one-time code is shown once;
 *   only a salted scrypt hash (`hr_anonymous_codes`) is kept. A wrong code and an unknown
 *   reference give the same answer (and the same work). Rate limiting is the endpoint's job.
 * - **Reference numbers** (`HR-2026-0042`, year in Europe/Budapest) come from `request_sequences`
 *   (prefix `HR`), unique and gapless even when closed tickets are purged.
 * - Not here: the notification e-mails/pushes of ticket events (reference and link only, §25.5)
 *   belong to the notification job, not to the repository.
 */
import {
  ContractError,
  HrApprovalInputSchema,
  HrCategoryInputSchema,
  HrTicketInputSchema,
  HrTicketMessageInputSchema,
  HrTicketSchema,
  HrTicketUpdateSchema,
  IsoDateTimeSchema,
  conflict,
  ctxScope,
  isAnonymous,
  notFound,
  parseInput,
  requireTenantId,
  validateFormData,
  validationError,
  type AnonymousTicketView,
  type Ctx,
  type HrApproval,
  type HrCategory,
  type HrRepo,
  type HrTicket,
  type HrTicketMessage,
  type HrTicketStatus,
} from "@churchy/contracts";
import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { PgUpdateSetSource } from "drizzle-orm/pg-core";
import { randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import type { Tx } from "../client";
import {
  absences,
  hrAnonymousCodes,
  hrApprovals,
  hrCategories,
  hrTicketMessages,
  hrTickets,
  media,
  people,
  requestSequences,
} from "../schema";
import { logAccess, logAccessEvent, type AccessAction } from "./access-log";
import {
  asUuid,
  expectRow,
  isoInstant,
  isoInstantOrNull,
  requireUuid,
  type DbAdapterBase,
  type PayloadEncryptor,
} from "./base";
import { expectAll, requireUuids } from "./shared";

type CategoryRow = typeof hrCategories.$inferSelect;
type TicketRow = typeof hrTickets.$inferSelect;
type MessageRow = typeof hrTicketMessages.$inferSelect;
type ApprovalRow = typeof hrApprovals.$inferSelect;

/** The ctx scopes that may reach HR rows: a parish, or a diocese through its delegations. */
type HrScope = { kind: "tenant"; tenantId: string } | { kind: "org"; orgId: string };

const TICKET = "HrTicket";
const CATEGORY = "HrCategory";
const DataSchema = HrTicketSchema.shape.data;
const HandoverSchema = HrTicketSchema.shape.handover.unwrap();
const PREFIX = "HR";
const READ_ONLY = "The ticket was handed over and is read-only";

// ---------------------------------------------------------------------------------------------
// anonymous access codes (SDD §25.4)
// ---------------------------------------------------------------------------------------------

/** No 0/O, 1/I/L: the code is read out and typed by hand (31 characters). */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const SCRYPT_KEYLEN = 32;

/** `XXXX-XXXX`: 8 characters of the alphabet from the platform's secure random source. */
function newAnonymousCode(): string {
  let chars = "";
  for (let i = 0; i < 8; i += 1) chars += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

/** Codes are compared without case, spaces and hyphens. */
const canonicalCode = (code: string): string => code.replace(/[\s-]+/g, "").toUpperCase();

const hashCode = (salt: Buffer, code: string): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(canonicalCode(code), salt, SCRYPT_KEYLEN, (error, key) =>
      error === null ? resolve(key) : reject(error),
    );
  });

// ---------------------------------------------------------------------------------------------
// row mapping
// ---------------------------------------------------------------------------------------------

function toCategory(row: CategoryRow): HrCategory {
  return {
    id: row.id,
    tenantId: row.tenantId,
    key: row.key,
    name: row.name,
    fields: row.fields,
    whoCanSubmit: row.whoCanSubmit as HrCategory["whoCanSubmit"],
    handlerPersonIds: row.handlerPersonIds,
    approvalChain: row.approvalChain,
    slaHours: row.slaHours,
    confidential: row.confidential,
    allowAnonymous: row.allowAnonymous,
    createsAbsence: row.createsAbsence,
    absenceType: row.absenceType,
    retentionDays: row.retentionDays,
    active: row.active,
    templateId: row.templateId,
    templateVersion: row.templateVersion,
  };
}

function toMessage(row: MessageRow, body: string): HrTicketMessage {
  return {
    id: row.id,
    tenantId: row.tenantId,
    ticketId: row.ticketId,
    authorPersonId: row.authorPersonId,
    body,
    internal: row.internal,
    attachmentMediaIds: row.attachmentMediaIds,
    createdAt: isoInstant(row.createdAt),
  };
}

function toApproval(row: ApprovalRow, comment: string | null): HrApproval {
  return {
    id: row.id,
    tenantId: row.tenantId,
    ticketId: row.ticketId,
    step: row.step,
    approverPersonId: row.approverPersonId,
    decision: row.decision as HrApproval["decision"],
    comment,
    decidedAt: isoInstant(row.decidedAt),
  };
}

export function dbHr(base: DbAdapterBase, encryptor?: PayloadEncryptor): HrRepo {
  const needEncryptor = (): PayloadEncryptor => {
    if (encryptor === undefined) {
      throw new Error(
        "HR tickets are stored encrypted (D-30): configure the DB adapter encryptor " +
          "(CHURCHY_MASTER_KEY) before switching DATA_ADAPTER_HR to db",
      );
    }
    return encryptor;
  };

  const decryptText = async (tenantId: string, value: Buffer | null): Promise<string | null> =>
    value === null ? null : needEncryptor().decrypt(tenantId, value);

  /** Decrypts a ticket row into the contract shape. Only after the policy check and the log write. */
  const toTicket = async (row: TicketRow): Promise<HrTicket> => {
    const enc = needEncryptor();
    const [subject, data, handover] = await Promise.all([
      enc.decrypt(row.tenantId, row.subjectEnc),
      enc.decrypt(row.tenantId, row.dataEnc),
      decryptText(row.tenantId, row.handoverEnc),
    ]);
    return {
      id: row.id,
      tenantId: row.tenantId,
      reference: row.reference,
      categoryId: row.categoryId,
      categoryKey: row.categoryKey,
      requesterPersonId: row.requesterPersonId,
      anonymous: row.anonymous,
      subject,
      data: parseInput(DataSchema, JSON.parse(data)),
      status: row.status as HrTicketStatus, // the pg enum is generated from HrTicketStatusSchema
      currentStep: row.currentStep,
      assigneePersonId: row.assigneePersonId,
      dueAt: isoInstantOrNull(row.dueAt),
      confidential: row.confidential,
      handover: handover === null ? null : parseInput(HandoverSchema, JSON.parse(handover)),
      closedAt: isoInstantOrNull(row.closedAt),
      purgeAfter: isoInstantOrNull(row.purgeAfter),
      createdAt: isoInstant(row.createdAt),
      updatedAt: isoInstant(row.updatedAt),
    };
  };

  // ---- contexts ------------------------------------------------------------------------------

  /** Tenant write: `CONTEXT` for org/platform ctx, `FORBIDDEN` for anonymous visitors. */
  const tenantWriter = (ctx: Ctx): string => {
    const tenantId = requireTenantId(ctx);
    if (isAnonymous(ctx)) {
      throw new ContractError("FORBIDDEN", "Anonymous visitors cannot change data");
    }
    return tenantId;
  };

  /** A read of HR rows: tenant or org ctx of a signed-in user; everything else gets `empty`. */
  const hrRead = <T>(
    ctx: Ctx,
    empty: T,
    fn: (tx: Tx, scope: HrScope) => Promise<T>,
  ): Promise<T> => {
    const scope = ctxScope(ctx);
    if (isAnonymous(ctx) || scope.kind === "platform") return Promise.resolve(empty);
    return base.run(ctx, (tx) => fn(tx, scope));
  };

  /** Who may change HR rows: a signed-in user of a tenant or an organization ctx. */
  const writeScope = (ctx: Ctx): HrScope => {
    const scope = ctxScope(ctx);
    if (isAnonymous(ctx)) {
      throw new ContractError("FORBIDDEN", "This operation needs a signed-in user");
    }
    if (scope.kind === "platform") {
      throw new ContractError("CONTEXT", "This operation needs a tenant or organization context");
    }
    return scope;
  };

  /** A change of HR rows by a tenant or an org ctx (the diocese handles delegated tickets). */
  const hrWrite = <T>(ctx: Ctx, fn: (tx: Tx, scope: HrScope) => Promise<T>): Promise<T> => {
    const scope = writeScope(ctx);
    return base.run(ctx, (tx) => fn(tx, scope));
  };

  /** Explicit filter next to RLS: the tenant's rows, or (org) never a confidential ticket. */
  const ticketScope = (scope: HrScope): SQL =>
    scope.kind === "tenant"
      ? eq(hrTickets.tenantId, scope.tenantId)
      : eq(hrTickets.confidential, false);

  const log = (
    tx: Tx,
    ctx: Ctx,
    scope: HrScope,
    tenantId: string,
    action: AccessAction,
    ticketIds: readonly string[],
  ) =>
    logAccess(tx, {
      tenantId,
      actorUserId: ctx.actor.userId,
      action,
      entity: "hr_ticket",
      entityIds: ticketIds,
      ...(scope.kind === "org" ? { detail: { orgId: scope.orgId } } : {}),
    });

  /** The ticket, locked for the transaction; `NOT_FOUND` when the ctx does not see it. */
  const lockTicket = async (tx: Tx, scope: HrScope, id: string): Promise<TicketRow> => {
    const uuid = requireUuid(id, TICKET);
    const rows = await tx
      .select()
      .from(hrTickets)
      .where(and(eq(hrTickets.id, uuid), ticketScope(scope)))
      .for("update")
      .limit(1);
    return expectRow(rows, TICKET, id);
  };

  /** Like `lockTicket` for a ticket that must still be editable (not handed over). */
  const lockOpenTicket = async (tx: Tx, scope: HrScope, id: string): Promise<TicketRow> => {
    const row = await lockTicket(tx, scope, id);
    if (row.handoverEnc !== null) throw conflict(READ_ONLY);
    return row;
  };

  /** A visible ticket (id and tenant only), without locking. */
  const visibleTicket = async (tx: Tx, scope: HrScope, id: string) => {
    const uuid = asUuid(id);
    if (uuid === null) return null;
    const rows = await tx
      .select({ id: hrTickets.id, tenantId: hrTickets.tenantId })
      .from(hrTickets)
      .where(and(eq(hrTickets.id, uuid), ticketScope(scope)))
      .limit(1);
    return rows[0] ?? null;
  };

  /**
   * The parish a visible ticket belongs to (a diocese learns it only from the database), so the
   * content can be encrypted under that parish's key BEFORE the transaction. `NOT_FOUND` when the
   * ctx does not see the ticket. Not a read of the ticket: nothing is returned but the tenant id.
   */
  const tenantOf = async (ctx: Ctx, id: string): Promise<string> => {
    const scope = writeScope(ctx);
    const found = await base.run(ctx, (tx) => visibleTicket(tx, scope, id));
    if (found === null) throw notFound(TICKET, id);
    return found.tenantId;
  };

  /** Runs a change, logs it and returns the decrypted ticket (decrypted after the commit). */
  const changed = async (
    ctx: Ctx,
    action: AccessAction,
    fn: (tx: Tx, scope: HrScope) => Promise<TicketRow>,
  ): Promise<HrTicket> => {
    needEncryptor();
    const row = await hrWrite(ctx, async (tx, scope) => {
      const result = await fn(tx, scope);
      await log(tx, ctx, scope, result.tenantId, action, [result.id]);
      return result;
    });
    return toTicket(row);
  };

  // ---- anonymous channel ---------------------------------------------------------------------

  /** A salt that matches nothing, so an unknown reference costs the same as a wrong code. */
  const dummySalt = randomBytes(16);

  /** The anonymous ticket of this reference when the code matches, else null. */
  const byCode = async (ctx: Ctx, reference: string, code: string): Promise<TicketRow | null> => {
    const tenantId = tenantWriter(ctx);
    needEncryptor();
    const found = await base.run(ctx, async (tx) => {
      const rows = await tx
        .select({ ticket: hrTickets, salt: hrAnonymousCodes.salt, hash: hrAnonymousCodes.hash })
        .from(hrTickets)
        .innerJoin(
          hrAnonymousCodes,
          and(
            eq(hrAnonymousCodes.tenantId, hrTickets.tenantId),
            eq(hrAnonymousCodes.ticketId, hrTickets.id),
          ),
        )
        .where(
          and(
            eq(hrTickets.tenantId, tenantId),
            eq(hrTickets.reference, reference),
            eq(hrTickets.anonymous, true),
          ),
        )
        .limit(1);
      return rows[0] ?? null;
    });
    if (found === null) {
      await hashCode(dummySalt, code);
      return null;
    }
    const candidate = await hashCode(found.salt, code);
    return candidate.length === found.hash.length && timingSafeEqual(candidate, found.hash)
      ? found.ticket
      : null;
  };

  // ---- repository ----------------------------------------------------------------------------

  return {
    async listCategories(ctx) {
      return hrRead<HrCategory[]>(ctx, [], async (tx, scope) => {
        const rows = await tx
          .select()
          .from(hrCategories)
          .where(
            scope.kind === "tenant"
              ? eq(hrCategories.tenantId, scope.tenantId)
              : eq(hrCategories.confidential, false),
          )
          .orderBy(asc(hrCategories.name), asc(hrCategories.id));
        return rows.map(toCategory);
      });
    },

    async upsertCategory(ctx, input) {
      tenantWriter(ctx);
      const { id, ...data } = parseInput(HrCategoryInputSchema, input);
      const handlers = requireUuids(data.handlerPersonIds, "Person");
      return base.write(ctx, async (tx, tenantId) => {
        if (handlers.length > 0) {
          const found = await tx
            .select({ id: people.id })
            .from(people)
            .where(and(eq(people.tenantId, tenantId), inArray(people.id, handlers)));
          expectAll(found.length, handlers.length, "Person");
        }
        const values = { ...data, handlerPersonIds: handlers };
        if (id === undefined) {
          const rows = await tx
            .insert(hrCategories)
            .values({ ...values, tenantId })
            .returning();
          return toCategory(expectRow(rows, CATEGORY, "new"));
        }
        const uuid = requireUuid(id, CATEGORY);
        const existing = expectRow(
          await tx
            .select()
            .from(hrCategories)
            .where(and(eq(hrCategories.tenantId, tenantId), eq(hrCategories.id, uuid)))
            .for("update")
            .limit(1),
          CATEGORY,
          id,
        );
        const rows = await tx
          .update(hrCategories)
          .set(values)
          .where(and(eq(hrCategories.tenantId, tenantId), eq(hrCategories.id, uuid)))
          .returning();
        const row = expectRow(rows, CATEGORY, id);
        // The delegation key is denormalized on the tickets, and a category that becomes
        // confidential closes its existing tickets too: access only ever tightens here.
        if (existing.key !== row.key) {
          await tx
            .update(hrTickets)
            .set({ categoryKey: row.key })
            .where(and(eq(hrTickets.tenantId, tenantId), eq(hrTickets.categoryId, row.id)));
        }
        if (row.confidential && !existing.confidential) {
          await tx
            .update(hrTickets)
            .set({ confidential: true })
            .where(and(eq(hrTickets.tenantId, tenantId), eq(hrTickets.categoryId, row.id)));
        }
        return toCategory(row);
      });
    },

    async listTickets(ctx, filter = {}) {
      if (!isAnonymous(ctx)) needEncryptor();
      const requester =
        filter.requesterPersonId === undefined ? undefined : asUuid(filter.requesterPersonId);
      const category = filter.categoryId === undefined ? undefined : asUuid(filter.categoryId);
      const tenants =
        filter.tenantIds === undefined
          ? undefined
          : filter.tenantIds.map((t) => asUuid(t)).filter((t): t is string => t !== null);
      if (
        requester === null ||
        category === null ||
        (tenants !== undefined && tenants.length === 0)
      ) {
        ctxScope(ctx);
        return []; // an id that is no uuid names no row
      }
      const rows = await hrRead<TicketRow[]>(ctx, [], async (tx, scope) => {
        const found = await tx
          .select()
          .from(hrTickets)
          .where(
            and(
              ticketScope(scope),
              filter.status === undefined ? undefined : eq(hrTickets.status, filter.status),
              category === undefined ? undefined : eq(hrTickets.categoryId, category),
              requester === undefined ? undefined : eq(hrTickets.requesterPersonId, requester),
              tenants === undefined ? undefined : inArray(hrTickets.tenantId, tenants),
            ),
          )
          .orderBy(desc(hrTickets.createdAt), desc(hrTickets.id));
        // one entry per ticket and parish (a diocese lists several parishes)
        for (const tenantId of new Set(found.map((r) => r.tenantId))) {
          await log(
            tx,
            ctx,
            scope,
            tenantId,
            "list",
            found.filter((r) => r.tenantId === tenantId).map((r) => r.id),
          );
        }
        return found;
      });
      return Promise.all(rows.map(toTicket));
    },

    async getTicket(ctx, id) {
      const uuid = asUuid(id);
      if (!isAnonymous(ctx)) needEncryptor();
      const row = await hrRead<TicketRow | null>(ctx, null, async (tx, scope) => {
        if (uuid === null) return null;
        const rows = await tx
          .select()
          .from(hrTickets)
          .where(and(eq(hrTickets.id, uuid), ticketScope(scope)))
          .limit(1);
        const found = rows[0];
        if (found === undefined) return null;
        await log(tx, ctx, scope, found.tenantId, "read", [found.id]);
        return found;
      });
      return row === null ? null : toTicket(row);
    },

    async createTicket(ctx, input) {
      tenantWriter(ctx);
      const data = parseInput(HrTicketInputSchema, input);
      const enc = needEncryptor();
      const tenantId = requireTenantId(ctx);
      const categoryId = requireUuid(data.categoryId, CATEGORY);
      const requesterId =
        data.requesterPersonId === null ? null : requireUuid(data.requesterPersonId, "Person");
      // encrypted before the transaction (see the header): the ciphertext does not depend on it
      const [subjectEnc, dataEnc] = await Promise.all([
        enc.encrypt(tenantId, data.subject),
        enc.encrypt(tenantId, JSON.stringify(data.data)),
      ]);

      const row = await base.write(ctx, async (tx, tid) => {
        const categories = await tx
          .select()
          .from(hrCategories)
          .where(
            and(
              eq(hrCategories.tenantId, tid),
              eq(hrCategories.id, categoryId),
              eq(hrCategories.active, true),
            ),
          )
          .limit(1);
        const category = expectRow(categories, CATEGORY, data.categoryId);
        if (data.anonymous && !category.allowAnonymous) {
          throw validationError([
            { path: ["anonymous"], message: "This category does not allow anonymous tickets" },
          ]);
        }
        const issues = validateFormData(category.fields, data.data);
        if (issues.length > 0) {
          throw validationError(issues.map((i) => ({ ...i, path: ["data", ...i.path] })));
        }

        // reference: per-tenant, per-year counter, never below the highest number in use
        const years = await tx.execute<{ y: number }>(
          sql`select extract(year from (now() at time zone 'Europe/Budapest'))::int as y`,
        );
        const year = Number(years.rows[0]?.y);
        const used = await tx.execute<{ m: number }>(
          sql`select coalesce(max(substring(reference from '-([0-9]+)$')::int), 0) as m
              from hr_tickets where tenant_id = ${tid} and reference like ${`${PREFIX}-${year}-%`}`,
        );
        const floor = Number(used.rows[0]?.m ?? 0);
        const counter = await tx
          .insert(requestSequences)
          .values({ tenantId: tid, prefix: PREFIX, year, lastSerial: floor + 1 })
          .onConflictDoUpdate({
            target: [requestSequences.tenantId, requestSequences.prefix, requestSequences.year],
            set: { lastSerial: sql`greatest(${requestSequences.lastSerial}, ${floor}) + 1` },
          })
          .returning({ serial: requestSequences.lastSerial });
        const serial = expectRow(counter, TICKET, "new").serial;
        const reference = `${PREFIX}-${year}-${String(serial).padStart(4, "0")}`;

        const inserted = await tx
          .insert(hrTickets)
          .values({
            tenantId: tid,
            reference,
            categoryId: category.id,
            categoryKey: category.key,
            requesterPersonId: requesterId,
            anonymous: data.anonymous,
            subjectEnc,
            dataEnc,
            confidential: category.confidential,
            dueAt:
              category.slaHours === null
                ? null
                : new Date(Date.now() + category.slaHours * 3_600_000).toISOString(),
          })
          .returning();
        const created = expectRow(inserted, TICKET, "new");
        await log(tx, ctx, { kind: "tenant", tenantId: tid }, tid, "create", [created.id]);
        return created;
      });
      return toTicket(row);
    },

    async updateTicket(ctx, id, patch) {
      const data = parseInput(HrTicketUpdateSchema, patch);
      return changed(ctx, "update", async (tx, scope) => {
        const row = await lockOpenTicket(tx, scope, id);
        const set: PgUpdateSetSource<typeof hrTickets> = { updatedAt: sql`now()` };
        if (data.currentStep !== undefined) set.currentStep = data.currentStep;
        if (data.assigneePersonId !== undefined) {
          set.assigneePersonId =
            data.assigneePersonId === null ? null : requireUuid(data.assigneePersonId, "Person");
        }
        if (data.dueAt !== undefined) {
          set.dueAt = data.dueAt === null ? null : new Date(data.dueAt).toISOString();
        }
        const next = data.status ?? row.status;
        set.status = next;
        if (next === "lezart" && row.status !== "lezart") {
          const categories = await tx
            .select({ retentionDays: hrCategories.retentionDays })
            .from(hrCategories)
            .where(
              and(eq(hrCategories.tenantId, row.tenantId), eq(hrCategories.id, row.categoryId)),
            )
            .limit(1);
          const closed = new Date();
          set.closedAt = closed.toISOString();
          set.purgeAfter = new Date(
            closed.getTime() + (categories[0]?.retentionDays ?? 3 * 365) * 86_400_000,
          ).toISOString();
        } else if (next !== "lezart") {
          set.closedAt = null;
          set.purgeAfter = null;
        }
        const rows = await tx
          .update(hrTickets)
          .set(set)
          .where(and(eq(hrTickets.tenantId, row.tenantId), eq(hrTickets.id, row.id)))
          .returning();
        return expectRow(rows, TICKET, id);
      });
    },

    async handOver(ctx, id, handover) {
      const record = parseInput(HandoverSchema, handover);
      const enc = needEncryptor();
      const handoverEnc = await enc.encrypt(await tenantOf(ctx, id), JSON.stringify(record));
      return changed(ctx, "handover", async (tx, scope) => {
        const row = await lockOpenTicket(tx, scope, id);
        const rows = await tx
          .update(hrTickets)
          .set({ handoverEnc, updatedAt: sql`now()` })
          .where(and(eq(hrTickets.tenantId, row.tenantId), eq(hrTickets.id, row.id)))
          .returning();
        return expectRow(rows, TICKET, id);
      });
    },

    async listMessages(ctx, ticketId, options = {}) {
      if (!isAnonymous(ctx)) needEncryptor();
      const rows = await hrRead<MessageRow[]>(ctx, [], async (tx, scope) => {
        const ticket = await visibleTicket(tx, scope, ticketId);
        if (ticket === null) return [];
        const found = await tx
          .select()
          .from(hrTicketMessages)
          .where(
            and(
              eq(hrTicketMessages.tenantId, ticket.tenantId),
              eq(hrTicketMessages.ticketId, ticket.id),
              options.includeInternal === true ? undefined : eq(hrTicketMessages.internal, false),
            ),
          )
          .orderBy(asc(hrTicketMessages.createdAt), asc(hrTicketMessages.id));
        await log(tx, ctx, scope, ticket.tenantId, "messages", [ticket.id]);
        return found;
      });
      return Promise.all(
        rows.map(async (r) => toMessage(r, (await decryptText(r.tenantId, r.bodyEnc)) ?? "")),
      );
    },

    async addMessage(ctx, ticketId, input) {
      const data = parseInput(HrTicketMessageInputSchema, input);
      const enc = needEncryptor();
      const mediaIds = requireUuids(data.attachmentMediaIds, "Media");
      const seenTenant = await tenantOf(ctx, ticketId);
      const bodyEnc = await enc.encrypt(seenTenant, data.body);
      const row = await hrWrite(ctx, async (tx, scope) => {
        const ticket = await lockOpenTicket(tx, scope, ticketId);
        if (ticket.tenantId !== seenTenant) throw notFound(TICKET, ticketId);
        if (mediaIds.length > 0) {
          const found = await tx
            .select({ id: media.id })
            .from(media)
            .where(and(eq(media.tenantId, ticket.tenantId), inArray(media.id, mediaIds)));
          expectAll(found.length, mediaIds.length, "Media");
        }
        const rows = await tx
          .insert(hrTicketMessages)
          .values({
            tenantId: ticket.tenantId,
            ticketId: ticket.id,
            // a diocesan handler has no person record in the parish: the message carries none
            authorPersonId: scope.kind === "tenant" ? asUuid(ctx.actor.personId) : null,
            bodyEnc,
            internal: data.internal,
            attachmentMediaIds: mediaIds,
          })
          .returning();
        await log(tx, ctx, scope, ticket.tenantId, "message", [ticket.id]);
        return expectRow(rows, TICKET, ticketId);
      });
      return toMessage(row, data.body);
    },

    async listApprovals(ctx, ticketId) {
      if (!isAnonymous(ctx)) needEncryptor();
      const rows = await hrRead<ApprovalRow[]>(ctx, [], async (tx, scope) => {
        const ticket = await visibleTicket(tx, scope, ticketId);
        if (ticket === null) return [];
        const found = await tx
          .select()
          .from(hrApprovals)
          .where(
            and(eq(hrApprovals.tenantId, ticket.tenantId), eq(hrApprovals.ticketId, ticket.id)),
          )
          .orderBy(asc(hrApprovals.step), asc(hrApprovals.decidedAt), asc(hrApprovals.id));
        await log(tx, ctx, scope, ticket.tenantId, "approvals", [ticket.id]);
        return found;
      });
      return Promise.all(
        rows.map(async (r) => toApproval(r, await decryptText(r.tenantId, r.commentEnc))),
      );
    },

    async recordApproval(ctx, ticketId, input) {
      const data = parseInput(HrApprovalInputSchema, input);
      const enc = needEncryptor();
      const approver = requireUuid(data.approverPersonId, "Person");
      const seenTenant = await tenantOf(ctx, ticketId);
      const commentEnc = data.comment === null ? null : await enc.encrypt(seenTenant, data.comment);
      const row = await hrWrite(ctx, async (tx, scope) => {
        const ticket = await lockOpenTicket(tx, scope, ticketId);
        if (ticket.tenantId !== seenTenant) throw notFound(TICKET, ticketId);
        const rows = await tx
          .insert(hrApprovals)
          .values({
            tenantId: ticket.tenantId,
            ticketId: ticket.id,
            step: data.step,
            approverPersonId: approver,
            decision: data.decision,
            commentEnc,
          })
          .returning();
        await log(tx, ctx, scope, ticket.tenantId, "approval", [ticket.id]);
        return expectRow(rows, TICKET, ticketId);
      });
      return toApproval(row, data.comment);
    },

    async issueAnonymousCode(ctx, ticketId) {
      tenantWriter(ctx);
      const code = newAnonymousCode();
      const salt = randomBytes(16);
      const hash = await hashCode(salt, code);
      await base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(ticketId, TICKET);
        const rows = await tx
          .select()
          .from(hrTickets)
          .where(and(eq(hrTickets.tenantId, tenantId), eq(hrTickets.id, uuid)))
          .for("update")
          .limit(1);
        const ticket = expectRow(rows, TICKET, ticketId);
        if (!ticket.anonymous) {
          throw validationError([{ path: ["ticketId"], message: "The ticket is not anonymous" }]);
        }
        const issued = await tx
          .select({ ticketId: hrAnonymousCodes.ticketId })
          .from(hrAnonymousCodes)
          .where(
            and(eq(hrAnonymousCodes.tenantId, tenantId), eq(hrAnonymousCodes.ticketId, ticket.id)),
          )
          .limit(1);
        if (issued[0] !== undefined) throw conflict("The access code was issued already");
        await tx.insert(hrAnonymousCodes).values({ tenantId, ticketId: ticket.id, salt, hash });
        await log(tx, ctx, { kind: "tenant", tenantId }, tenantId, "code", [ticket.id]);
      });
      return code;
    },

    async openWithAnonymousCode(ctx, reference, code) {
      const ticket = await byCode(ctx, reference, code);
      if (ticket === null) return null;
      const messages = await base.run(ctx, async (tx) => {
        const rows = await tx
          .select()
          .from(hrTicketMessages)
          .where(
            and(
              eq(hrTicketMessages.tenantId, ticket.tenantId),
              eq(hrTicketMessages.ticketId, ticket.id),
              eq(hrTicketMessages.internal, false),
            ),
          )
          .orderBy(asc(hrTicketMessages.createdAt), asc(hrTicketMessages.id));
        await log(
          tx,
          ctx,
          { kind: "tenant", tenantId: ticket.tenantId },
          ticket.tenantId,
          "anonymous_read",
          [ticket.id],
        );
        return rows;
      });
      const [subject, bodies] = await Promise.all([
        needEncryptor().decrypt(ticket.tenantId, ticket.subjectEnc),
        Promise.all(messages.map((m) => needEncryptor().decrypt(m.tenantId, m.bodyEnc))),
      ]);
      return {
        reference: ticket.reference,
        status: ticket.status as HrTicketStatus,
        subject,
        createdAt: isoInstant(ticket.createdAt),
        confidential: ticket.confidential,
        handedOver: ticket.handoverEnc !== null,
        messages: messages.map((m, i) => ({
          id: m.id,
          body: bodies[i] ?? "",
          createdAt: isoInstant(m.createdAt),
          fromRequester: m.authorPersonId === null,
        })),
      } satisfies AnonymousTicketView;
    },

    async replyWithAnonymousCode(ctx, reference, code, body) {
      const ticket = await byCode(ctx, reference, code);
      if (ticket === null) throw notFound(TICKET);
      if (ticket.handoverEnc !== null) throw conflict(READ_ONLY);
      const data = parseInput(HrTicketMessageInputSchema, { body });
      const bodyEnc = await needEncryptor().encrypt(ticket.tenantId, data.body);
      const row = await base.write(ctx, async (tx, tenantId) => {
        // the handover may have happened since: lock and check again
        const locked = await lockOpenTicket(tx, { kind: "tenant", tenantId }, ticket.id);
        const rows = await tx
          .insert(hrTicketMessages)
          .values({
            tenantId,
            ticketId: locked.id,
            authorPersonId: null,
            bodyEnc,
            internal: false,
            attachmentMediaIds: [],
          })
          .returning();
        await log(tx, ctx, { kind: "tenant", tenantId }, tenantId, "anonymous_reply", [locked.id]);
        return expectRow(rows, TICKET, ticket.id);
      });
      return toMessage(row, data.body);
    },

    async purgeExpired(ctx, now) {
      const limit = new Date(parseInput(IsoDateTimeSchema, now)).toISOString();
      return base.write(ctx, async (tx, tenantId) => {
        const expired = sql`${hrTickets.tenantId} = ${tenantId}
          and ${hrTickets.status} = 'lezart'
          and ${hrTickets.purgeAfter} is not null
          and ${hrTickets.purgeAfter} < ${limit}::timestamptz`;
        // absences keep their row; they only lose the pointer to the purged ticket
        await tx
          .update(absences)
          .set({ ticketId: null })
          .where(
            and(
              eq(absences.tenantId, tenantId),
              sql`${absences.ticketId} in (select ${hrTickets.id} from ${hrTickets} where ${expired})`,
            ),
          );
        // messages, approvals and access codes go with the ticket (FK cascade)
        const rows = await tx.delete(hrTickets).where(expired).returning({ id: hrTickets.id });
        // the count only, never content (SDD §8.3)
        await logAccessEvent(tx, {
          tenantId,
          actorUserId: ctx.actor.userId,
          action: "purge",
          entity: "hr_ticket",
          detail: { purged: rows.length },
        });
        return rows.length;
      });
    },
  };
}
