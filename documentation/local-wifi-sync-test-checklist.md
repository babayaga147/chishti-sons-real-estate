# Local Wi-Fi Sync — Two-Device Test Checklist

Use this checklist only with empty/new V3 installations or synthetic records. The transport is on the feature branch and must not be used with business data until the test passes.

## 1. Install and prepare

- Install the Windows x64 test installer and Android debug APK built from the same feature branch.
- Connect the Windows PC and Android phone to the same private Wi-Fi network.
- Temporarily disconnect VPNs or guest Wi-Fi isolation if the devices cannot reach each other.
- Allow the Windows app through Windows Defender Firewall on Private networks when prompted.
- On Android 17, grant **Local network access** when the app requests it.

## 2. Pair the devices

1. On Windows, open Settings → Device synchronisation → Start secure pairing.
2. Copy the displayed private IPv4 address, one-time code, and SHA-256 certificate fingerprint.
3. On Android, open Device Synchronisation and enter those values. Keep port 47831 unless the Windows app shows a different port.
4. Approve the named Android device on Windows.
5. Confirm the Windows PC identity on Android.
6. Verify both sides show one paired device.

The code expires after two minutes and can be used once. The TLS certificate pin must match exactly.

## 3. Bidirectional synthetic record test

1. Create a contact on Windows with a clearly synthetic name, e.g. SYNC TEST — WINDOWS.
2. Create a different contact on Android, e.g. SYNC TEST — ANDROID.
3. Tap **Sync now** on Android.
4. Verify both contacts appear on both devices.
5. Edit one of the contacts on Android, sync again, and verify the update appears on Windows.
6. Archive a separate synthetic test contact on Windows, sync, and verify it is archived on Android.

## 4. Duplicate and conflict test

- Repeat a sync without making changes. It should not create duplicate records.
- Edit the same synthetic contact on both devices before syncing either side. Sync and verify a conflict is recorded and neither version is silently overwritten.
- Verify the open-conflict count increases. Conflict review/resolution UI is not yet part of V1.

## 5. Revocation test

- Revoke the Android device from Windows Settings, then verify Android sync is rejected.
- Pair again, then use **Revoke pairing** on Android and verify the Windows paired-device count decreases.

## 6. V1 limits and pass criteria

V1 transfers contacts, properties, deals, finance ledger entries, and meetings. Commission sidecars, individual finance payment history, business-profile settings, media metadata, and media file bytes remain local.

A test passes only when pairing, both-direction transfer, archive/tombstone handling, duplicate delivery, conflict preservation, and revocation have all been observed on the physical PC and phone. A successful CI build alone is not a physical-network test.
