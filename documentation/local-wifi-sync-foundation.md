# Local Wi-Fi Sync — Foundation and Safety Rules

## Current milestone

The original local identity and journal foundation is now extended on the isolated `feature-lan-sync-transport` branch with a private-LAN HTTPS listener, explicit two-sided pairing, Android certificate pinning, and a bounded core-record exchange client. It is not merged into `main`. The branch has automated synthetic tests and a successful Android APK build, but physical-device Wi-Fi testing is still required before enabling it for business use. No cloud service is used.

## Local device identity

- Each V3 database receives a random UUID stored in `app_metadata.sync_device_id`.
- The identity is created once and remains stable across app restarts and ordinary database backups.
- A restored database carries its identity with it; before pairing a cloned/restored database as a second physical device, the identity must be rotated to avoid duplicate device identities.
- The local installation is recorded in `sync_devices`.

## Change journal

SQLite triggers append inserts, updates, archives, and physical deletes from the `records` table to `sync_changes`. Journal entries include:
- globally unique change ID
- record ID and record type
- operation (upsert/delete)
- record revision
- JSON snapshot including archive timestamp
- change timestamp

The journal is append-only in this milestone. It is not marked delivered and is not pruned. This intentionally avoids claiming successful delivery before a transport and acknowledgement protocol exist.

Core records currently journalled: contacts, properties, deals, ledger entries, and meetings.

Additional SQLite journal coverage now includes:
- commission terms, payer receipts and co-agent payout history (stored together in the commission JSON record)
- individual finance instalment/payment records
- media metadata and soft-delete markers (not the actual media bytes or device-specific absolute file paths)

Still not included in the journal:
- business profile and other app metadata
- actual managed media file bytes; these require checksums, resumable transfer and safe destination handling before media sync can be enabled.

## Conflict and transport policy

Future sync must not use last-write-wins silently. If both devices edit the same record from a shared base revision, preserve both versions and create a reviewable conflict. Deletes/archives must be represented as tombstones and must not be resurrected by stale updates.

Pairing must require explicit user approval on both devices. Network transport must be encrypted and authenticated. A pairing code alone must never be treated as a permanent reusable password. Never expose the SQLite database directly over the LAN.

## Safety constraints

- Do not point V3 at the legacy app's user-data folder.
- Do not automatically overwrite a local record with a remote payload.
- Do not clear the change journal until the receiving peer has acknowledged durable application.
- Back up both databases before the first real sync.
- Media files need checksum verification and resumable transfer before enabling media sync.
