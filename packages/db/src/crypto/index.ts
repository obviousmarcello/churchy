// D-30 encryption service (SDD §8.3): envelope encryption, per-tenant data keys, env master key.
export {
  createDataEncryption,
  failClosedEncryption,
  type DataEncryption,
  type DataEncryptionOptions,
} from "./data-encryption";
export {
  CIPHERTEXT_FORMAT,
  EncryptionError,
  ciphertextKeyVersion,
  decryptValue,
  encryptValue,
  generateDataKey,
  unwrapDataKey,
  wrapDataKey,
} from "./envelope";
export {
  EnvMasterKeyProvider,
  MASTER_KEY_ENV,
  MASTER_KEY_PREVIOUS_ENV,
  hasMasterKey,
  kekIdOf,
  type MasterKeyProvider,
} from "./master-key";
