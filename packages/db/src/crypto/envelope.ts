/**
 * AES-256-GCM primitives of the envelope encryption (D-30, SDD §8.3). Pure: no database, no
 * environment. Two layers use them:
 *
 * - a **data key** (random, per tenant and version) encrypts the sensitive values;
 * - the **master key** (KEK, from the environment/secrets manager) wraps the data keys.
 *
 * Layouts (binary; error messages never contain key material or plaintext):
 *
 *   ciphertext  = 0x01 | keyVersion (uint32 BE) | iv (12) | encrypted | tag (16)
 *   wrapped key = iv (12) | encrypted key (32) | tag (16)
 *
 * The additional authenticated data binds every ciphertext to its tenant (and key version), and
 * every wrapped key to its tenant and version: a value copied into another tenant's row, or a
 * wrapped key moved to another tenant, fails to decrypt instead of decrypting wrongly.
 */
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
/** Format version byte of a ciphertext. */
export const CIPHERTEXT_FORMAT = 0x01;
const HEADER_BYTES = 1 + 4;

/** Failure of an encryption operation. The message never contains key material or plaintext. */
export class EncryptionError extends Error {
  constructor(
    readonly code: "CONFIG" | "DECRYPT" | "KEY_NOT_FOUND" | "FORMAT",
    message: string,
  ) {
    super(message);
    this.name = "EncryptionError";
  }
}

const aad = (purpose: string, tenantId: string, version: number) =>
  Buffer.from(`churchy:${purpose}:${tenantId.toLowerCase()}:${version}`, "utf8");

function seal(key: Buffer, plaintext: Buffer, additional: Buffer): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(additional);
  const body = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([iv, body, cipher.getAuthTag()]);
}

function open(key: Buffer, sealed: Buffer, additional: Buffer): Buffer {
  if (sealed.length < IV_BYTES + TAG_BYTES) throw new EncryptionError("FORMAT", "Malformed data");
  const iv = sealed.subarray(0, IV_BYTES);
  const tag = sealed.subarray(sealed.length - TAG_BYTES);
  const body = sealed.subarray(IV_BYTES, sealed.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(additional);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    // wrong key, wrong tenant/version, or tampered data: one indistinguishable failure
    throw new EncryptionError("DECRYPT", "Decryption failed");
  }
}

/** A fresh random data key. */
export const generateDataKey = (): Buffer => randomBytes(KEY_BYTES);

/** Wraps a data key under a master key, bound to its tenant and version. */
export function wrapDataKey(
  masterKey: Buffer,
  dataKey: Buffer,
  tenantId: string,
  version: number,
): Buffer {
  return seal(masterKey, dataKey, aad("dek", tenantId, version));
}

/** Unwraps a data key. `DECRYPT` when the master key, tenant or version do not match. */
export function unwrapDataKey(
  masterKey: Buffer,
  wrapped: Buffer,
  tenantId: string,
  version: number,
): Buffer {
  const key = open(masterKey, wrapped, aad("dek", tenantId, version));
  if (key.length !== KEY_BYTES) throw new EncryptionError("FORMAT", "Malformed data key");
  return key;
}

/** Encrypts `plaintext` (UTF-8) under a tenant's data key. */
export function encryptValue(
  dataKey: Buffer,
  tenantId: string,
  version: number,
  plaintext: string,
): Buffer {
  const header = Buffer.alloc(HEADER_BYTES);
  header[0] = CIPHERTEXT_FORMAT;
  header.writeUInt32BE(version, 1);
  return Buffer.concat([
    header,
    seal(dataKey, Buffer.from(plaintext, "utf8"), aad("value", tenantId, version)),
  ]);
}

/** The data-key version a ciphertext was written with (`FORMAT` for foreign data). */
export function ciphertextKeyVersion(ciphertext: Buffer): number {
  if (
    ciphertext.length < HEADER_BYTES + IV_BYTES + TAG_BYTES ||
    ciphertext[0] !== CIPHERTEXT_FORMAT
  ) {
    throw new EncryptionError("FORMAT", "Not a Churchy ciphertext");
  }
  return ciphertext.readUInt32BE(1);
}

/** Decrypts a value with the data key of the version named in its header. */
export function decryptValue(dataKey: Buffer, tenantId: string, ciphertext: Buffer): string {
  const version = ciphertextKeyVersion(ciphertext);
  return open(dataKey, ciphertext.subarray(HEADER_BYTES), aad("value", tenantId, version)).toString(
    "utf8",
  );
}
