# Chishti & Sons Real Estate — V3

A local-first property and client management application for Windows and Android.

## Current status
V3 foundation is being built. The legacy application and its migration backups are separate and must not be modified by this project.

## Planned architecture
- Windows: Electron + React + SQLite
- Android: Kotlin + Jetpack Compose + Room
- Offline-first local data on each device
- Authenticated, encrypted local-network synchronization
- Versioned records, change journal, conflict review, and media-aware backups

## Development
```bash
npm install
npm run dev
```

The desktop build and native SQLite packaging will be added in subsequent milestones.

## Data migration
Legacy IndexedDB data must be exported and mapped before importing. Never point V3 at the legacy application profile.


## Synchronisation progress
- [x] Stable local device identity
- [x] SQLite change journal for contacts, properties, deals, finance entries and meetings
- [x] Local sync status, conflict count and privacy-safe recent activity log in Settings
- [x] Journal coverage for commission, payment history and media metadata (media bytes and business profile remain separate)
- [x] Additive V2 change-journal migration and legacy-event holdback (testing in progress)
- [ ] Implement secure device pairing and encrypted local Wi-Fi transport
- [ ] Bidirectional apply/acknowledgement protocol and conflict review
- [ ] Android app integration

The current milestone only records changes locally. It does not pair devices or transmit data.
See [the sync foundation and safety rules](documentation/local-wifi-sync-foundation.md).


### Device identity protection

The desktop now stores a local installation marker separately from SQLite backups. When a V3 database backup is restored into an already-initialized installation and its device ID differs from that installation's marker, the app rotates the device identity, revokes inherited peer trust, clears peer cursors, and holds journal events attributed to the original installation. This does not delete business records. Cross-installation restore testing is still required before LAN sync is enabled.
