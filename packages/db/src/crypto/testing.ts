/**
 * Test helper: the real D-30 service over a database, with a random master key that lives only in
 * the test process. Tests exercise the production implementation, not a stand-in.
 */
import { randomBytes } from "node:crypto";
import { createDbAdapterBase, type DbSource } from "../adapter/base";
import { createDataEncryption, type DataEncryption } from "./data-encryption";
import { EnvMasterKeyProvider, MASTER_KEY_ENV } from "./master-key";

/** An environment with a fresh random master key (and optionally previous keys). */
export function testMasterKeyEnv(previous: readonly string[] = []): NodeJS.ProcessEnv {
  return {
    [MASTER_KEY_ENV]: randomBytes(32).toString("base64"),
    ...(previous.length === 0 ? {} : { CHURCHY_MASTER_KEY_PREVIOUS: previous.join(",") }),
  };
}

/** The encryption service over `source` (the `churchy_app` connection), random master key. */
export function createTestEncryption(
  source: DbSource,
  env: NodeJS.ProcessEnv = testMasterKeyEnv(),
): DataEncryption {
  return createDataEncryption(createDbAdapterBase(source), new EnvMasterKeyProvider(env));
}
