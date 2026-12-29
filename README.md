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
