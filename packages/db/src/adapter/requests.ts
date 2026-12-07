/**
 * DB adapter of module `requests` (`RequestRepo`, FR-201…206, D-28, D-29, SDD §8.3, §12): rite
 * request forms and the pastoral requests inbox.
 *
 * Special-category data (C-03). What a visitor submits (`data`) and the office's internal `notes`
 * are stored only as ciphertext — `pastoral_requests.data_enc` / `notes_enc`, AES-256-GCM under
 * the tenant's data key (D-30, `PayloadEncryptor`). Without a configured encryptor every method
 * that needs one fails with a configuration error: plaintext never reaches those columns.
 *
 * - **Decryption happens after the policy check**, in this repository: anonymous visitors and
 *   organization/platform contexts get the empty value before any row is read.
 * - **Every read is access-logged** (`access_log`, NFR-17): one row per request returned by `get`
 *   / `list` or changed by `setStatus` / `assign` / `addNote` (they return the decrypted request),
 *   written in the same transaction as the read, so a read that cannot be logged does not happen.
 *   The log holds the actor, the request id, the action and the time — never the content.
 * - Encryption never runs inside the transaction (it takes its own connection for the key
 *   rows), so a saturated pool cannot deadlock on itself: rows are read and logged in one
 *   transaction, decrypted after it; writes encrypt first and update with a compare-and-set on the
 *   previous ciphertext (notes).
 * - Reference numbers (`KER-2026-0042`, year in Europe/Budapest) come from `request_sequences`, a
 *   per-church, per-prefix, per-year counter incremented in the same transaction: unique and
 *   gapless even when closed requests are purged.
 * - Not here: the office notification and requester confirmation e-mails (D-29 AC2/AC3) belong to
 *   the notification job, not to the repository.
 */
import {
  ContractError,
  FormDefinitionInputSchema,
  IsoDateTimeSchema,
  PastoralRequestSchema,
  RequestStatusSchema,
  RequestSubmissionSchema,
  conflict,
  isAnonymous,
  notFound,
  parseInput,
  requireTenantId,
  validateFormData,
  validationError,
  type Ctx,
  type FormData,
  type FormDefinition,
  type PastoralRequest,
  type RequestRepo,
  type RequestStatus,
} from "@churchy/contracts";
import { and, asc, desc, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Tx } from "../client";
import { formDefinitions, memberships, pastoralRequests, requestSequences } from "../schema";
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
import { isPgState, staffRead } from "./shared";

type FormRow = typeof formDefinitions.$inferSelect;
type RequestRow = typeof pastoralRequests.$inferSelect;
type Note = PastoralRequest["notes"][number];

const NoteBodySchema = PastoralRequestSchema.shape.notes.element.shape.body;
const DataSchema = PastoralRequestSchema.shape.data;
const NotesSchema = PastoralRequestSchema.shape.notes;
const FORM = "FormDefinition";
const REQUEST = "PastoralRequest";
const ENTITY = "pastoral_request" as const;
/** Attempts of a compare-and-set note append before reporting a conflict. */
const NOTE_RETRIES = 5;

function toForm(row: FormRow): FormDefinition {
  return {
    id: row.id,
    tenantId: row.tenantId,
    key: row.key,
    title: row.title,
    fields: row.fields,
    notifyEmails: row.notifyEmails,
    confirmationText: row.confirmationText,
    retentionDays: row.retentionDays,
    referencePrefix: row.referencePrefix,
    active: row.active,
    createdAt: isoInstant(row.createdAt),
    updatedAt: isoInstant(row.updatedAt),
  };
}

export function dbRequests(base: DbAdapterBase, encryptor?: PayloadEncryptor): RequestRepo {
  const needEncryptor = (): PayloadEncryptor => {
    if (encryptor === undefined) {
      throw new Error(
        "Pastoral requests are stored encrypted (D-30): configure the DB adapter encryptor " +
          "(CHURCHY_MASTER_KEY) before switching DATA_ADAPTER_REQUESTS to db",
      );
    }
    return encryptor;
  };

  /** Decrypts a row into the contract shape. Only called after the policy check and the log write. */
  const toRequest = async (row: RequestRow): Promise<PastoralRequest> => {
    const enc = needEncryptor();
    const data = parseInput(
      DataSchema,
      JSON.parse(await enc.decrypt(row.tenantId, row.dataEnc)),
    ) as FormData;
    const notes =
      row.notesEnc === null
        ? []
        : parseInput(NotesSchema, JSON.parse(await enc.decrypt(row.tenantId, row.notesEnc)));
    return {
      id: row.id,
      tenantId: row.tenantId,
      formId: row.formId,
      formKey: row.formKey,
      reference: row.reference,
      data,
      status: row.status as RequestStatus, // the pg enum is generated from RequestStatusSchema
      assigneeUserId: row.assigneeUserId,
      notes,
      consentAt: isoInstant(row.consentAt),
      consentTextHash: row.consentTextHash,
      createdAt: isoInstant(row.createdAt),
      closedAt: isoInstantOrNull(row.closedAt),
      purgeAfter: isoInstantOrNull(row.purgeAfter),
    };
  };

  const actorOf = (ctx: Ctx) => ctx.actor.userId;

  /** The row, locked for the transaction; `NOT_FOUND` for another tenant's or a non-uuid id. */
  const lockRow = async (tx: Tx, tenantId: string, id: string): Promise<RequestRow> => {
    const uuid = requireUuid(id, REQUEST);
    const rows = await tx
      .select()
      .from(pastoralRequests)
      .where(and(eq(pastoralRequests.tenantId, tenantId), eq(pastoralRequests.id, uuid)))
      .for("update")
      .limit(1);
    return expectRow(rows, REQUEST, id);
  };

  /** Runs a staff change, logs it, and returns the decrypted request (decrypted after commit). */
  const changed = async (
    ctx: Ctx,
    action: AccessAction,
    fn: (tx: Tx, tenantId: string) => Promise<RequestRow>,
  ): Promise<PastoralRequest> => {
    needEncryptor();
    const row = await base.write(ctx, async (tx, tenantId) => {
      const result = await fn(tx, tenantId);
      await logAccess(tx, {
        tenantId,
        actorUserId: actorOf(ctx),
        action,
        entity: ENTITY,
        entityIds: [result.id],
      });
      return result;
    });
    return toRequest(row);
  };

  const formWhere = (ctx: Ctx, tenantId: string, ...more: (SQL | undefined)[]) =>
    and(
      eq(formDefinitions.tenantId, tenantId),
      ...(isAnonymous(ctx) ? [eq(formDefinitions.active, true)] : []),
      ...more,
    );

  return {
    listForms(ctx, options) {
      return base.read(ctx, [], async (tx, tenantId) => {
        const all = options?.includeInactive === true && !isAnonymous(ctx);
        const rows = await tx
          .select()
          .from(formDefinitions)
          .where(
            all
              ? eq(formDefinitions.tenantId, tenantId)
              : and(eq(formDefinitions.tenantId, tenantId), eq(formDefinitions.active, true)),
          )
          .orderBy(asc(formDefinitions.title), asc(formDefinitions.id));
        return rows.map(toForm);
      });
    },

    getForm(ctx, key) {
      return base.read(ctx, null, async (tx, tenantId) => {
        const rows = await tx
          .select()
          .from(formDefinitions)
          .where(formWhere(ctx, tenantId, eq(formDefinitions.key, key)))
          .limit(1);
        return rows[0] === undefined ? null : toForm(rows[0]);
      });
    },

    upsertForm(ctx, input) {
      return base.write(ctx, async (tx, tenantId) => {
        const { id, ...data } = parseInput(FormDefinitionInputSchema, input);
        if (id === undefined) {
          const rows = await tx
            .insert(formDefinitions)
            .values({ ...data, tenantId })
            .returning();
          return toForm(expectRow(rows, FORM, "new"));
        }
        const uuid = requireUuid(id, FORM);
        const rows = await tx
          .update(formDefinitions)
          .set({ ...data, updatedAt: sql`now()` })
          .where(and(eq(formDefinitions.tenantId, tenantId), eq(formDefinitions.id, uuid)))
          .returning();
        return toForm(expectRow(rows, FORM, id));
      });
    },

    deleteForm(ctx, id) {
      return base.write(ctx, async (tx, tenantId) => {
        const uuid = requireUuid(id, FORM);
        try {
          const rows = await tx
            .delete(formDefinitions)
            .where(and(eq(formDefinitions.tenantId, tenantId), eq(formDefinitions.id, uuid)))
            .returning({ id: formDefinitions.id });
          expectRow(rows, FORM, id);
        } catch (error) {
          // the composite foreign key of pastoral_requests: requests still reference the form
          if (isPgState(error, "23503")) throw conflict("Requests still reference this form");
          throw error;
        }
      });
    },

    async submit(ctx, input) {
      // The one anonymous write: any tenant ctx may submit (`requests.submit` is public).
      const tenantId = requireTenantId(ctx);
      const submission = parseInput(RequestSubmissionSchema, input);
      const enc = needEncryptor();

      const form = await base.run(ctx, async (tx) => {
        const rows = await tx
          .select()
          .from(formDefinitions)
          .where(
            and(
              eq(formDefinitions.tenantId, tenantId),
              eq(formDefinitions.key, submission.formKey),
              eq(formDefinitions.active, true),
            ),
          )
          .limit(1);
        return rows[0] === undefined ? null : toForm(rows[0]);
      });
      if (form === null) throw notFound(FORM, submission.formKey);
      const issues = validateFormData(form.fields, submission.data);
      if (issues.length > 0) {
        throw validationError(issues.map((i) => ({ ...i, path: ["data", ...i.path] })));
      }

      // encrypted before the transaction (see the header): the ciphertext does not depend on it
      const dataEnc = await enc.encrypt(tenantId, JSON.stringify(submission.data));

      return base.run(ctx, async (tx) => {
        const year = sql`extract(year from (now() at time zone 'Europe/Budapest'))::smallint`;
        const counter = await tx
          .insert(requestSequences)
          .values({ tenantId, prefix: form.referencePrefix, year, lastSerial: 1 })
          .onConflictDoUpdate({
            target: [requestSequences.tenantId, requestSequences.prefix, requestSequences.year],
            set: { lastSerial: sql`${requestSequences.lastSerial} + 1` },
          })
          .returning({ year: requestSequences.year, serial: requestSequences.lastSerial });
        const { year: issuedYear, serial } = expectRow(counter, REQUEST, "new");
        const reference = `${form.referencePrefix}-${issuedYear}-${String(serial).padStart(4, "0")}`;
        const rows = await tx
          .insert(pastoralRequests)
          .values({
            tenantId,
            formId: form.id,
            formKey: form.key,
            reference,
            dataEnc,
            consentAt: new Date().toISOString(),
            consentTextHash: submission.consentTextHash,
          })
          .returning({ id: pastoralRequests.id, reference: pastoralRequests.reference });
        return expectRow(rows, REQUEST, "new");
      });
    },

    async list(ctx, filter = {}) {
      const status =
        filter.status === undefined ? undefined : parseInput(RequestStatusSchema, filter.status);
      const bound = (value: string | undefined) =>
        value === undefined
          ? undefined
          : new Date(parseInput(IsoDateTimeSchema, value)).toISOString();
      const from = bound(filter.from);
      const to = bound(filter.to);
      if (!isAnonymous(ctx)) needEncryptor();
      const rows = await staffRead<RequestRow[]>(base, ctx, [], async (tx, tenantId) => {
        const found = await tx
          .select()
          .from(pastoralRequests)
          .where(
            and(
              eq(pastoralRequests.tenantId, tenantId),
              status === undefined ? undefined : eq(pastoralRequests.status, status),
              filter.formKey === undefined
                ? undefined
                : eq(pastoralRequests.formKey, filter.formKey),
              from === undefined ? undefined : gte(pastoralRequests.createdAt, from),
              to === undefined ? undefined : lte(pastoralRequests.createdAt, to),
            ),
          )
          .orderBy(desc(pastoralRequests.createdAt), desc(pastoralRequests.id));
        await logAccess(tx, {
          tenantId,
          actorUserId: actorOf(ctx),
          action: "list",
          entity: ENTITY,
          entityIds: found.map((r) => r.id),
        });
        return found;
      });
      return Promise.all(rows.map(toRequest));
    },

    async get(ctx, id) {
      const uuid = asUuid(id);
      if (!isAnonymous(ctx)) needEncryptor();
      const row = await staffRead<RequestRow | null>(base, ctx, null, async (tx, tenantId) => {
        if (uuid === null) return null;
        const rows = await tx
          .select()
          .from(pastoralRequests)
          .where(and(eq(pastoralRequests.tenantId, tenantId), eq(pastoralRequests.id, uuid)))
          .limit(1);
        const found = rows[0];
        if (found === undefined) return null;
        await logAccess(tx, {
          tenantId,
          actorUserId: actorOf(ctx),
          action: "read",
          entity: ENTITY,
          entityIds: [found.id],
        });
        return found;
      });
      return row === null ? null : toRequest(row);
    },

    setStatus(ctx, id, status) {
      const next = parseInput(RequestStatusSchema, status);
      return changed(ctx, "status", async (tx, tenantId) => {
        const row = await lockRow(tx, tenantId, id);
        if (next === "lezart" && row.status === "lezart") return row; // already closed: unchanged
        let closedAt: string | null = null;
        let purgeAfter: string | null = null;
        if (next === "lezart") {
          const forms = await tx
            .select({ retentionDays: formDefinitions.retentionDays })
            .from(formDefinitions)
            .where(and(eq(formDefinitions.tenantId, tenantId), eq(formDefinitions.id, row.formId)))
            .limit(1);
          const closed = new Date();
          closedAt = closed.toISOString();
          purgeAfter = new Date(
            closed.getTime() + (forms[0]?.retentionDays ?? 365) * 86_400_000,
          ).toISOString();
        }
        const rows = await tx
          .update(pastoralRequests)
          .set({ status: next, closedAt, purgeAfter })
          .where(and(eq(pastoralRequests.tenantId, tenantId), eq(pastoralRequests.id, row.id)))
          .returning();
        return expectRow(rows, REQUEST, id);
      });
    },

    assign(ctx, id, userId) {
      return changed(ctx, "assign", async (tx, tenantId) => {
        const row = await lockRow(tx, tenantId, id);
        let assignee: string | null = null;
        if (userId !== null) {
          assignee = requireUuid(userId, "Member");
          const member = await tx
            .select({ userId: memberships.userId })
            .from(memberships)
            .where(and(eq(memberships.tenantId, tenantId), eq(memberships.userId, assignee)))
            .limit(1);
          if (member[0] === undefined) throw notFound("Member", userId);
        }
        const rows = await tx
          .update(pastoralRequests)
          .set({ assigneeUserId: assignee })
          .where(and(eq(pastoralRequests.tenantId, tenantId), eq(pastoralRequests.id, row.id)))
          .returning();
        return expectRow(rows, REQUEST, id);
      });
    },

    async addNote(ctx, id, body) {
      const enc = needEncryptor();
      const text = parseInput(NoteBodySchema, typeof body === "string" ? body.trim() : body);
      const authorUserId = actorOf(ctx);
      for (let attempt = 0; attempt < NOTE_RETRIES; attempt += 1) {
        // 1. the current ciphertext (this read is not a "read" of the request: the note author
        //    sees the notes anyway and the append is logged below)
        const current = await base.write(ctx, async (tx, tenantId) => {
          const uuid = requireUuid(id, REQUEST);
          const rows = await tx
            .select({ notesEnc: pastoralRequests.notesEnc })
            .from(pastoralRequests)
            .where(and(eq(pastoralRequests.tenantId, tenantId), eq(pastoralRequests.id, uuid)))
            .limit(1);
          return expectRow(rows, REQUEST, id);
        });
        const tenantId = requireTenantId(ctx);
        const notes: Note[] =
          current.notesEnc === null
            ? []
            : parseInput(NotesSchema, JSON.parse(await enc.decrypt(tenantId, current.notesEnc)));
        notes.push({
          id: randomUUID(),
          authorUserId,
          body: text,
          createdAt: new Date().toISOString(),
        });
        const notesEnc = await enc.encrypt(tenantId, JSON.stringify(notes));

        // 2. compare-and-set on the previous ciphertext, logged in the same transaction
        const updated = await base.write(ctx, async (tx, tid) => {
          const uuid = requireUuid(id, REQUEST);
          const unchanged =
            current.notesEnc === null
              ? sql`${pastoralRequests.notesEnc} is null`
              : sql`${pastoralRequests.notesEnc} = ${current.notesEnc}`;
          const rows = await tx
            .update(pastoralRequests)
            .set({ notesEnc })
            .where(
              and(eq(pastoralRequests.tenantId, tid), eq(pastoralRequests.id, uuid), unchanged),
            )
            .returning();
          const row = rows[0];
          if (row === undefined) return null; // somebody else appended meanwhile
          await logAccess(tx, {
            tenantId: tid,
            actorUserId: authorUserId,
            action: "note",
            entity: ENTITY,
            entityIds: [row.id],
          });
          return row;
        });
        if (updated !== null) return toRequest(updated);
      }
      throw new ContractError("CONFLICT", "The notes were changed concurrently; try again");
    },

    async purgeExpired(ctx, now) {
      const limit = new Date(parseInput(IsoDateTimeSchema, now)).toISOString();
      return base.write(ctx, async (tx, tenantId) => {
        const rows = await tx
          .delete(pastoralRequests)
          .where(
            and(
              eq(pastoralRequests.tenantId, tenantId),
              sql`${pastoralRequests.purgeAfter} is not null`,
              sql`${pastoralRequests.purgeAfter} < ${limit}::timestamptz`,
            ),
          )
          .returning({ id: pastoralRequests.id });
        // the count only, never content (SDD §8.3)
        await logAccessEvent(tx, {
          tenantId,
          actorUserId: actorOf(ctx),
          action: "purge",
          entity: ENTITY,
          detail: { purged: rows.length },
        });
        return rows.length;
      });
    },
  };
}
