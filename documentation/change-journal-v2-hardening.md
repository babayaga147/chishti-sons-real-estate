# Change Journal V2 — Hardening Plan

## Why this phase comes before network pairing

The current local journal is useful for auditing that changes are detected, but it is not yet a safe replication log.

Current gaps found during review:
- The core `records` table has a revision, but the commission, finance-payment and media triggers currently write a constant revision of 1.
- Journal rows do not yet carry an explicit entity type, source device ID, or base revision.
- The existing journal uses random change IDs and timestamps for display/order; timestamps must not be used as the replication conflict rule.
- Permanent deletion of media is journalled, but actual media bytes are intentionally not part of this phase.

No network listener or data transfer should be enabled until these gaps are addressed and tested.

## V2 journal envelope

Each journal event will have:
- `change_id`: globally unique immutable event ID.
- `source_device_id`: the local installation ID that created the event.
- `entity_type`: one of contact, property, deal, ledger_entry, meeting, commission, finance_payment, or media_asset.
- `record_id`: stable entity ID.
- `operation`: upsert or delete.
- `base_revision`: revision observed before the mutation, where the entity is revisioned.
- `revision`: resulting entity revision.
- `payload_json`: validated entity snapshot or tombstone metadata.
- `created_at`: informational timestamp only.

For append-only payment/receipt/payout events, event identity and idempotency are primary. They must not be treated as ordinary mutable records or merged by timestamp.

## Safe migration requirements

- Add columns using additive SQLite migrations; do not drop or rebuild user tables.
- Preserve all existing journal rows and mark their source/version metadata as legacy-unknown. Do not fabricate historical source devices or base revisions.
- Existing pending legacy journal rows must be held for a controlled baseline/reconciliation step, not blindly transmitted.
- Add monotonically increasing revisions for mutable commission and media metadata entities.
- Keep payment/receipt/payout history append-only wherever possible; a correction should be represented as a compensating event rather than silently rewriting history.
- Ensure triggers are recreated only after the new columns and revision fields exist.
- Keep `sync_applying` suppression around remote application, and test that incoming changes do not create echo events.
- Ensure device identity is unique per physical installation. Restoring a database backup to a second device must not silently clone the identity.

## Required tests before transport

1. Fresh database creates the V2 schema.
2. Existing V1 database upgrades without losing records, media metadata, payment history, commission history, conflicts, or journal rows.
3. Insert/update/archive/delete each mutable entity and inspect its event envelope.
4. Payment, commission receipt and co-agent payout events have unique IDs and correct parent references.
5. An incoming-apply transaction creates no outbound echo events.
6. Reopening the app does not increment revisions or create duplicate events.
7. Restored/copied database identity is detected and safely rotated before pairing.
8. Legacy journal rows remain held until a baseline policy is explicitly selected.

## Release gate

Only after the above tests pass should the Windows LAN HTTPS service be added. The first network milestone should expose device information only; it must not transfer business records. Pairing and sync endpoints remain separate later milestones.


## Implementation status

The first additive migration has been committed:
- Adds source device ID, entity type, base revision, and journal version to journal rows.
- Adds revision columns to commission and media metadata entities.
- Replaces the old triggers after the additive columns are present.
- New journal rows carry the V2 event envelope.
- Old rows remain un-attributed and are counted as legacy-held.
- The pending-change query excludes legacy-held rows; no old event is eligible for a future transfer by accident.
- No network listener or transfer has been added.

This is a first migration pass, not a transport release. It still requires testing on both a fresh database and an existing populated database, plus review of every mutation path before any sync endpoint is enabled.


## Installation identity protection — implementation pass

The desktop now keeps a local installation marker outside the SQLite database backup:
- `local-installation-id.txt` in the Electron user-data directory.
- On startup, the marker is compared with the database's `sync_device_id`.
- The normal V3 Restore Backup workflow performs the same check immediately after reopening the restored database.
- If they differ, the app rotates to a new device ID, marks every inherited peer as untrusted, clears peer cursors, and registers the current installation.
- Existing journal events retain their original source-device attribution. Events from another installation are held and excluded from the current device's pending outbound query.
- Existing business records, commission history, finance history, media metadata, and conflicts are not deleted by identity rotation.

Important limits:
- This protects the app's supported SQLite backup/restore workflow across already-initialized installations.
- Copying an entire Electron user-data directory, including the local marker, is outside this protection and must not be used to clone an installation.
- A database restored from another device needs a deliberate baseline/reconciliation policy before its inherited changes can be synchronized.
- No LAN listener, pairing, or record transfer is enabled by this change.
- This implementation still requires a controlled restore test on a second initialized Windows installation before it is considered validated.
