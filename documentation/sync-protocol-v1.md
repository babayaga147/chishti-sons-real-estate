# Sync Protocol V1 — Design and Safety Contract

## Status
Implementation is in progress on the isolated `feature-lan-sync-transport` branch and is not merged into `main`.

Implemented in this branch:
- Windows HTTPS listener bound to a private IPv4 LAN interface, using a self-signed certificate whose private key is protected by Electron safeStorage.
- Eight-digit, single-use pairing invitation with a two-minute expiry and attempt limiting.
- Explicit approval on Windows and a separate confirmation on Android.
- Android certificate SHA-256 pinning, private-LAN IPv4 restriction, Android 17 `ACCESS_LOCAL_NETWORK` runtime permission handling, and Android Keystore AES-GCM credential storage.
- Authenticated, replay-checked push, pull, acknowledgement, and pairing-revocation endpoints.
- Bounded bidirectional batches, per-peer acknowledgements, duplicate-safe application, and conflict preservation.
- Synthetic Windows server/storage tests and an Android APK build workflow.

Not yet verified:
- Physical Windows-PC-to-Android Wi-Fi pairing and transfer on real devices.
- Interrupted-transfer and process-crash recovery on real devices.
- Conflict review/resolution UI.

V1 transport is deliberately restricted to contacts, properties, deals, ledger entries, and meetings. Commission sidecars, finance-payment history, media metadata/bytes, and business-profile settings are not transferred in this milestone. Unsupported journal entities remain local and are not sent by the V1 transport. The current desktop app remains local-only.

## Goals
- Pair Windows desktop and native Android only when the user approves on both devices.
- Work over the same trusted Wi-Fi network without cloud, USB, or ADB.
- Keep each device's SQLite database independent and usable offline.
- Exchange changes in both directions without silently overwriting concurrent edits.
- Recover safely after interrupted transfers.

## Transport
- HTTPS only; never expose SQLite or a raw database file over the LAN.
- Bind the desktop sync service only to the selected private LAN interface, never all interfaces by default or a public interface.
- Generate a per-installation TLS key and certificate. The pairing QR contains the certificate SHA-256 fingerprint; Android pins that fingerprint. A changed fingerprint requires explicit re-pairing.
- Reject plain HTTP, untrusted certificates, mismatched fingerprints, unknown devices, and unauthenticated requests.
- Wi-Fi network membership is not authentication.

## Pairing ceremony
1. User opens Settings > Device synchronisation on Windows and chooses Start pairing.
2. Windows creates a cryptographically random, single-use pairing secret with a short expiry (target: 2 minutes). QR contains protocol version, LAN address/port, desktop device ID, TLS certificate fingerprint, and the one-time secret.
3. Android scans the QR and validates protocol version and TLS fingerprint before requesting pairing.
4. Windows displays the requesting phone's device name and platform. The user must approve or reject.
5. Android also asks the user to confirm the Windows device identity. Both sides must approve.
6. Derive independent long-term peer credentials using standard cryptographic key agreement and a KDF. Store secrets in Android Keystore and Windows protected local storage; never reuse the one-time secret as a credential.
7. Consume the one-time secret whether pairing succeeds or fails; expire automatically. Allow either device to revoke pairing.

The QR is a short-lived invitation, not a permanent password. Never put business records, client details, sync PINs, or database paths in it.

## Versioned API shape
All requests include protocolVersion 1, requestId, senderDeviceId, and authenticated peer identity. Reject unsupported versions and replayed request IDs.

Initial endpoints:
- GET /v1/device/info — public device identity and protocol capabilities only.
- POST /v1/pair/request — submit one-time pairing proof and requesting device public key.
- POST /v1/pair/approve — desktop-user approval; never approve automatically.
- POST /v1/sync/manifest — exchange per-entity cursors and capabilities, not record payloads.
- POST /v1/sync/pull — request a bounded page of journal changes after a peer-specific cursor.
- POST /v1/sync/push — submit bounded changes with change IDs and base revisions.
- POST /v1/sync/ack — acknowledge only after the receiving database transaction commits durably.
- POST /v1/sync/conflicts/resolve — submit an explicit user-selected resolution while retaining both source versions.

Use JSON envelopes with strict schemas, size limits, pagination, and timeouts. Never accept arbitrary SQL, file paths, or filesystem locations from a peer.

## Change application rules
- Each change has a globally unique change ID, entity type, record ID, operation, source device ID, source revision, base revision, timestamp, and payload.
- Apply a page in a SQLite transaction. Validate every entity and relationship before commit.
- Deduplicate by change ID. Replaying a committed change must have no additional effect.
- Acknowledge only after commit; a crash before acknowledgement may cause safe replay.
- Keep peer-specific cursors. One peer's acknowledgement must not mark changes delivered to every peer.
- Do not use timestamps as the sole ordering or conflict rule.
- If the local record still matches the incoming change's base revision, apply it and increment local revision.
- If both sides changed since the common base, preserve both payloads in sync_conflicts; do not overwrite either automatically.
- A tombstone must prevent an older upsert from resurrecting an archived/deleted record.
- Conflict resolution retains original local and remote versions and records who selected the resolution and when.

## Entity dependencies
Apply parent records before dependent records where possible:
1. contacts and properties
2. deals and meetings
3. finance entries and commission terms
4. finance payment history and commission receipts/payouts
5. media metadata and links

If a dependency is missing, hold the change as pending or a conflict; never silently drop it.

## Media transfer
Media bytes are a separate phase:
- SHA-256 content hash, declared size and MIME type.
- Chunked, resumable transfer with bounded chunk sizes.
- Write to a temporary file inside the managed media directory.
- Verify final size and hash before atomic rename and database registration.
- Never accept a destination path from the remote device.
- Keep media sync disabled until interruption, duplicate, and corruption tests pass.

## Recovery and safety tests required before real data sync
- Pairing expires and cannot be reused.
- Wrong TLS fingerprint and unknown peer are rejected.
- User rejection prevents trust creation.
- Duplicate changes are idempotent.
- Interrupted page transfer resumes without loss or double application.
- Crash after commit but before acknowledgement safely replays.
- Simultaneous edits create a conflict and preserve both versions.
- Delete/archive followed by stale update does not resurrect data.
- Database backup and integrity check succeed before and after test sync.
- No sync operation touches the legacy app profile or its backups.

## Explicit non-goals for V1
- Internet/cloud sync.
- Automatic conflict winner selection.
- Automatic recurring finance entries.
- Syncing the legacy app directly.
- Sending actual media bytes before the dedicated media transfer phase is complete.
