/**
 * Outbox of the mock adapter (SDD §4.4 *Kimenő levelek*). The types and the param guard live in
 * `@churchy/contracts` (module `outbox`); this file keeps the old import path working.
 */
export { LONG_TEXT_PARAMS, assertSafeParams } from "@churchy/contracts";
export type {
  OutboxChannel,
  OutboxDraft,
  OutboxEntry,
  OutboxFilter,
  OutboxParams,
  OutboxPersona,
  OutboxRecipient,
  OutboxTemplate,
} from "@churchy/contracts";
