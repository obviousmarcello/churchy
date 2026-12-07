import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  EncryptionError,
  ciphertextKeyVersion,
  decryptValue,
  encryptValue,
  generateDataKey,
  unwrapDataKey,
  wrapDataKey,
} from "./envelope";
import { EnvMasterKeyProvider, MASTER_KEY_ENV, hasMasterKey, kekIdOf } from "./master-key";
import { failClosedEncryption } from "./data-encryption";

const T1 = "11111111-1111-4111-8111-111111111111";
const T2 = "22222222-2222-4222-8222-222222222222";
const b64 = () => randomBytes(32).toString("base64");

function codeOf(fn: () => unknown): string {
  try {
    fn();
  } catch (error) {
    return error instanceof EncryptionError ? error.code : `other: ${String(error)}`;
  }
  return "no error";
}

describe("envelope (AES-256-GCM)", () => {
  it("round-trips UTF-8 text and never contains the plaintext", () => {
    const key = generateDataKey();
    const text = "Szülők: Árvíztűrő Tükörfúrógép — TITKOS-JELZO-42";
    const sealed = encryptValue(key, T1, 1, text);
    expect(sealed.toString("latin1")).not.toContain("TITKOS");
    expect(sealed.toString("utf8")).not.toContain("TITKOS");
    expect(decryptValue(key, T1, sealed)).toBe(text);
    expect(ciphertextKeyVersion(sealed)).toBe(1);
  });

  it("uses a fresh IV: the same plaintext never encrypts to the same bytes", () => {
    const key = generateDataKey();
    expect(encryptValue(key, T1, 1, "x").equals(encryptValue(key, T1, 1, "x"))).toBe(false);
  });

  it("binds a value to its tenant: another tenant's id cannot decrypt it", () => {
    const key = generateDataKey();
    const sealed = encryptValue(key, T1, 1, "titok");
    expect(codeOf(() => decryptValue(key, T2, sealed))).toBe("DECRYPT");
  });

  it("detects tampering and a wrong key", () => {
    const key = generateDataKey();
    const sealed = encryptValue(key, T1, 3, "titok");
    const flipped = Buffer.from(sealed);
    flipped[flipped.length - 20] = flipped[flipped.length - 20]! ^ 1;
    expect(codeOf(() => decryptValue(key, T1, flipped))).toBe("DECRYPT");
    expect(codeOf(() => decryptValue(generateDataKey(), T1, sealed))).toBe("DECRYPT");
    // the version in the header is authenticated too
    const relabelled = Buffer.from(sealed);
    relabelled.writeUInt32BE(4, 1);
    expect(codeOf(() => decryptValue(key, T1, relabelled))).toBe("DECRYPT");
  });

  it("rejects foreign or truncated data without leaking anything", () => {
    expect(codeOf(() => ciphertextKeyVersion(Buffer.from("plain text, not ciphertext")))).toBe(
      "FORMAT",
    );
    expect(codeOf(() => ciphertextKeyVersion(Buffer.alloc(3)))).toBe("FORMAT");
  });

  it("wraps a data key bound to tenant and version", () => {
    const master = randomBytes(32);
    const dek = generateDataKey();
    const wrapped = wrapDataKey(master, dek, T1, 1);
    expect(wrapped.includes(dek)).toBe(false);
    expect(unwrapDataKey(master, wrapped, T1, 1).equals(dek)).toBe(true);
    expect(codeOf(() => unwrapDataKey(master, wrapped, T2, 1))).toBe("DECRYPT");
    expect(codeOf(() => unwrapDataKey(master, wrapped, T1, 2))).toBe("DECRYPT");
    expect(codeOf(() => unwrapDataKey(randomBytes(32), wrapped, T1, 1))).toBe("DECRYPT");
  });
});

describe("EnvMasterKeyProvider", () => {
  it("fails closed without a master key and never echoes a malformed one", () => {
    expect(hasMasterKey({})).toBe(false);
    expect(hasMasterKey({ [MASTER_KEY_ENV]: "  " })).toBe(false);
    expect(() => new EnvMasterKeyProvider({})).toThrow(/CHURCHY_MASTER_KEY is not set/);
    const secret = Buffer.from("too short secret").toString("base64");
    try {
      new EnvMasterKeyProvider({ [MASTER_KEY_ENV]: secret });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EncryptionError);
      expect((error as Error).message).not.toContain(secret);
      expect((error as Error).message).toMatch(/openssl rand -base64 32/);
    }
  });

  it("wraps under the current key and unwraps under current and previous keys", async () => {
    const oldKey = b64();
    const newKey = b64();
    const before = new EnvMasterKeyProvider({ [MASTER_KEY_ENV]: oldKey });
    const dek = generateDataKey();
    const { kekId, wrapped } = await before.wrap(dek, T1, 1);
    expect(kekId).toBe(kekIdOf(Buffer.from(oldKey, "base64")));

    const after = new EnvMasterKeyProvider({
      [MASTER_KEY_ENV]: newKey,
      CHURCHY_MASTER_KEY_PREVIOUS: oldKey,
    });
    expect(after.currentKekId).not.toBe(kekId);
    expect((await after.unwrap(kekId, wrapped, T1, 1)).equals(dek)).toBe(true);

    const withoutOld = new EnvMasterKeyProvider({ [MASTER_KEY_ENV]: newKey });
    await expect(withoutOld.unwrap(kekId, wrapped, T1, 1)).rejects.toMatchObject({
      code: "KEY_NOT_FOUND",
    });
  });
});

describe("failClosedEncryption", () => {
  it("throws a configuration error on every use", async () => {
    const enc = failClosedEncryption("no key");
    await expect(enc.encrypt(T1, "x")).rejects.toMatchObject({ code: "CONFIG" });
    await expect(enc.decrypt(T1, Buffer.alloc(40))).rejects.toMatchObject({ code: "CONFIG" });
  });
});
