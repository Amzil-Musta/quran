# MyQPT — My Quran Progress Tracker (v1.0.0)

Offline-first personal Quran memorization, revision, and daily reading progress tracker built with React Native, Expo, TypeScript, Expo Router, and `expo-sqlite`.

> MyQPT tracks progress for a physical paper Mushaf. It does **not** contain Quran text, audio, tafsir, accounts, ads, analytics, or external APIs.

## Modules

- **الحفظ (Hifd):** 60 Hizbs × 8 Thumns × 3 portions with automatic Mushaf page mapping (`page = 3 + ((hizb - 1) * 8) + (thumn - 1)`), weekly progress (Mon–Sun), and dedicated ring calendar.
- **المراجعة (Moraja3a):** Sequential rotation strictly across fully memorized Hizbs (2/day), immutable historical assignments, and separate Sunday comprehensive revision.
- **الورد (Wird):** Independent monthly reading schedule restarting from Hizb 1 on Day 1 of each month (Day 30 → 59–60, Day 31 → 1–2).
- **Backup & Restore:** Versioned local JSON export/import with strict schema validation and atomic SQLite transactions.

## Development & Verification

```bash
npm install
npm run typecheck   # Strict TypeScript check
npm test            # Unit, SQLite constraint, transaction & backup/restore tests
npm start           # Start Expo dev server
```

## Production Android APK

EAS Build (`eas.json`) is configured with `"android": { "buildType": "apk" }` for `production` and `preview` profiles:

```bash
eas login
eas build --platform android --profile production
```
