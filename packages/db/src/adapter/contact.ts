/**
 * DB adapter of module `contact` (`ContactRepo`, FR-008, D-12): the public contact form.
 *
 * The visitor's message (name, email, phone, subject, text) is personal data. It is validated,
 * then queued in `contact_messages` for the job worker that e-mails it to the office — as
 * **ciphertext only** (`payload_enc`, AES-256-GCM, D-30), never in plaintext, and nothing reads it
 * back through a repository. Without a configured encryptor the form fails closed
 * with a configuration error instead of storing plaintext.
 *
 * The reference number (`KAP-<year>-<serial>`, year in Europe/Budapest) comes from a per-church,
 * per-year counter row incremented in the same transaction, so it is unique and gapless per year
 * even if delivered messages are purged. Any tenant ctx may submit (also anonymous); organization
 * and platform contexts get `CONTEXT`.
 */
import { ContactMessageInputSchema, parseInput, requireTenantId } from "@churchy/contracts";
import type { ContactRepo } from "@churchy/contracts";
import { sql } from "drizzle-orm";
import { contactMessages, contactSequences } from "../schema";
import { expectRow, type DbAdapterBase, type PayloadEncryptor } from "./base";

export function dbContact(base: DbAdapterBase, encryptor?: PayloadEncryptor): ContactRepo {
  return {
    async submit(ctx, input) {
      const tenantId = requireTenantId(ctx);
      const data = parseInput(ContactMessageInputSchema, input);
      if (encryptor === undefined) {
        throw new Error(
          "The contact form stores messages encrypted (D-30): configure the DB adapter encryptor " +
            "before switching DATA_ADAPTER_CONTACT to db",
        );
      }
      // Encrypted before the transaction: the key service takes its own connection, which must
      // not happen while this one is held (a saturated pool would deadlock on itself).
      const payload = await encryptor.encrypt(
        tenantId,
        JSON.stringify({
          name: data.name,
          email: data.email,
          phone: data.phone,
          subject: data.subject,
          message: data.message,
        }),
      );
      // Anonymous visitors may submit: this is the one public write (like `requests.submit`).
      return base.run(ctx, async (tx) => {
        const year = sql`extract(year from (now() at time zone 'Europe/Budapest'))::smallint`;
        const counter = await tx
          .insert(contactSequences)
          .values({ tenantId, year, lastSerial: 1 })
          .onConflictDoUpdate({
            target: [contactSequences.tenantId, contactSequences.year],
            set: { lastSerial: sql`${contactSequences.lastSerial} + 1` },
          })
          .returning({ year: contactSequences.year, serial: contactSequences.lastSerial });
        const { year: issuedYear, serial } = expectRow(counter, "ContactMessage", "new");
        const reference = `KAP-${issuedYear}-${String(serial).padStart(4, "0")}`;
        await tx.insert(contactMessages).values({ tenantId, reference, payloadEnc: payload });
        return { reference };
      });
    },
  };
}
