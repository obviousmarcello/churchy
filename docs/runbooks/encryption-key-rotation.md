# Runbook: encryption keys (D-30, SDD §8.3)

Pastoral requests (`pastoral_requests.data_enc`, `notes_enc`) and contact messages
(`contact_messages.payload_enc`) are stored as AES-256-GCM ciphertext. Two key layers:

- **Data key**: random, one per church and version (`tenant_data_keys`). Encrypts the values.
  Stored only wrapped.
- **Master key** (KEK): wraps the data keys. Lives **only** in the secrets manager / environment
  (`CHURCHY_MASTER_KEY`), never in the database, the repository, logs or the demo.

Losing the master key makes every ciphertext permanently unreadable. Keep a sealed offline copy
under the church-data owner's control before the first real data.

## Generate and set the master key

```bash
openssl rand -base64 32      # → CHURCHY_MASTER_KEY (base64 of exactly 32 bytes)
```

Set it as a secret on the app (and the jobs worker) of staging/production only. The app refuses to
start with `DATA_ADAPTER_REQUESTS=db` or `DATA_ADAPTER_CONTACT=db` without it, and a malformed value
stops start-up too (the value is never printed). The demo deployment must not have it.

## Rotate the master key (e.g. yearly, or after a suspected leak of the key)

1. Generate a new key. Deploy with `CHURCHY_MASTER_KEY=<new>` and
   `CHURCHY_MASTER_KEY_PREVIOUS=<old>` (comma-separate several). Everything keeps working: data
   keys wrapped under the old key still unwrap.
2. Re-wrap the data keys (only the small wrapped keys change, no ciphertext is touched):
   `CHURCHY_MASTER_KEY=<new> CHURCHY_MASTER_KEY_PREVIOUS=<old> DATABASE_URL=<owner url> pnpm --filter @churchy/db db keys rewrap`
3. Check: `pnpm --filter @churchy/db db keys status` lists every key as `current master key`.
4. Remove `CHURCHY_MASTER_KEY_PREVIOUS` and redeploy. Destroy the old key (and the offline copy of
   it once the new one is sealed).

A data key wrapped under a key that is no longer configured fails with `KEY_NOT_FOUND`
(the message names only the non-secret key fingerprint).

## Rotate a church's data key

`DATABASE_URL=<owner url> pnpm --filter @churchy/db db keys rotate <tenant-uuid>` adds the next
version; new writes use it (running instances pick it up within a minute). Old versions stay in
`tenant_data_keys` and still decrypt older values; they are never deleted (the app role has no
DELETE grant). Existing values keep the version they were written with (notes get the newest
version whenever a note is added); re-encrypting everything under the new version needs a
re-encryption job that is not built yet. Until then rotating a data key protects new writes only, so
treat a suspected data-key leak as a master-key incident (rotate the master key and build the job).

## Drill record (D-30 AC3)

Run steps 1–4 on staging with the test master key and record date, operator and result here before
the first real data. Integration tests (`packages/db/src/adapter/requests.db.test.ts`) cover the
mechanics: new data key version, rewrap, old key alone fails, new key alone reads.

## Access log

`access_log` (append-only for the app role) records who read or changed which request and when.
Retention follows the tenant (removed with it); entries outlive purged requests. A viewer for it
(D-31/D-32 compliance UI) is not built yet: query it as the DB owner.
