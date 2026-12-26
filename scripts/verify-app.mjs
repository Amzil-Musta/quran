import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = resolve(import.meta.dirname, '..');
const outDir = mkdtempSync(join(tmpdir(), 'quran-tests-'));

try {
  // Compile pure logic modules + schema v1 using project TypeScript compiler (CommonJS for easy require)
  const entryFiles = [
    'src/constants/quran.ts',
    'src/utils/mushaf.ts',
    'src/utils/date.ts',
    'src/features/hifd/services/logic.ts',
    'src/features/moraja3a/services/logic.ts',
    'src/features/wird/services/logic.ts',
    'src/services/backupValidation.ts',
    'src/services/notificationLogic.ts',
    'src/database/schema/v1.ts',
    'src/database/schema/v2.ts',
    'src/database/transaction.ts',
  ].map((p) => join(root, p));

  execFileSync(
    process.execPath,
    [
      join(root, 'node_modules/typescript/bin/tsc'),
      '--outDir', outDir,
      '--rootDir', join(root, 'src'),
      '--module', 'commonjs',
      '--moduleResolution', 'node',
      '--ignoreDeprecations', '6.0',
      '--target', 'ES2022',
      '--strict',
      '--esModuleInterop',
      '--ignoreConfig',
      '--skipLibCheck',
      ...entryFiles,
    ],
    { stdio: 'inherit' },
  );

  // CommonJS loader for compiled output
  writeFileSync(join(outDir, 'package.json'), JSON.stringify({ type: 'commonjs' }));
  const { createRequire } = await import('node:module');
  const require = createRequire(join(outDir, 'package.json'));

  const quran = require('./constants/quran.js');
  const mushaf = require('./utils/mushaf.js');
  const dateUtil = require('./utils/date.js');
  const hifd = require('./features/hifd/services/logic.js');
  const moraja = require('./features/moraja3a/services/logic.js');
  const wird = require('./features/wird/services/logic.js');
  const backup = require('./services/backupValidation.js');
  const notifications = require('./services/notificationLogic.js');
  const { SCHEMA_V1_STATEMENTS } = require('./database/schema/v1.js');
  const { SETTINGS_V2_COLUMNS } = require('./database/schema/v2.js');
  const { runInTransaction } = require('./database/transaction.js');

  function applySchemaLatest(targetDb) {
    for (const stmt of SCHEMA_V1_STATEMENTS) targetDb.exec(stmt);
    const cols = new Set(targetDb.prepare('PRAGMA table_info(settings);').all().map((c) => c.name));
    for (const col of SETTINGS_V2_COLUMNS) {
      if (!cols.has(col.name)) targetDb.exec(col.sql);
    }
  }

  let passed = 0;
  function test(id, name, fn) {
    fn();
    passed++;
    console.log(`✓ [${id}] ${name}`);
  }

  // ── 6.1 Mushaf Page Mapping ───────────────────────────────────────────────
  test('M-1', 'Hizb 1, Thumn 1 = Page 3', () => {
    assert.equal(mushaf.calculateMushafPage(1, 1), 3);
  });
  test('M-2', 'Hizb 1, Thumn 8 = Page 10', () => {
    assert.equal(mushaf.calculateMushafPage(1, 8), 10);
  });
  test('M-3', 'Hizb 2, Thumn 1 = Page 11', () => {
    assert.equal(mushaf.calculateMushafPage(2, 1), 11);
  });
  test('M-4', 'Hizb 7, Thumn 1 = Page 51', () => {
    assert.equal(mushaf.calculateMushafPage(7, 1), 51);
  });
  test('M-5', 'Hizb 60, Thumn 8 = Page 482', () => {
    assert.equal(mushaf.calculateMushafPage(60, 8), 482);
  });
  test('M-6', 'Out-of-range hizb/thumn/portion throws', () => {
    assert.throws(() => mushaf.calculateMushafPage(0, 1));
    assert.throws(() => mushaf.calculateMushafPage(61, 1));
    assert.throws(() => mushaf.calculateMushafPage(1, 0));
    assert.throws(() => mushaf.calculateMushafPage(1, 9));
    assert.throws(() => mushaf.buildPosition(1, 1, 0));
    assert.throws(() => mushaf.buildPosition(1, 1, 4));
  });

  // ── 6.2 Real SQLite Schema Constraints & Initial Seed ─────────────────────
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const stmt of SCHEMA_V1_STATEMENTS) {
    db.exec(stmt);
  }
  const now = '2026-12-26T12:00:00.000Z';
  db.prepare(
    `INSERT INTO settings (
      id, baseline_memorized_hizbs, current_hizb, current_thumn, current_portion,
      weekly_thumn_target, portions_per_thumn, daily_portions_target,
      comprehensive_revision_day, revision_hizbs_per_day, wird_hizbs_per_day,
      language, theme, created_at, updated_at
    ) VALUES (1, 6, 7, 1, 3, 2, 3, 1, 0, 2, 2, 'ar', 'dark', ?, ?)`,
  ).run(now, now);
  db.prepare(
    `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
     VALUES (NULL, 7, 1, 1, 1, 1, ?, ?), (NULL, 7, 1, 2, 1, 1, ?, ?)`,
  ).run(now, now, now, now);

  test('D-1', 'Initial seed has baseline 6, current (7,1,3), only portions 1 & 2 completed', () => {
    const s = db.prepare('SELECT * FROM settings WHERE id = 1').get();
    assert.equal(s.baseline_memorized_hizbs, 6);
    assert.equal(s.current_hizb, 7);
    assert.equal(s.current_thumn, 1);
    assert.equal(s.current_portion, 3);
    const rows = db.prepare('SELECT * FROM memorization_records ORDER BY portion_number').all();
    assert.equal(rows.length, 2);
    assert.deepEqual(
      rows.map((r) => [r.date, r.hizb_number, r.thumn_number, r.portion_number, r.completed, r.is_initial]),
      [
        [null, 7, 1, 1, 1, 1],
        [null, 7, 1, 2, 1, 1],
      ],
    );
  });

  test('D-2', 'portion_number strictly constrained to 1..3 in SQLite', () => {
    assert.throws(() => {
      db.prepare(
        `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
         VALUES ('2026-12-26', 7, 1, 0, 1, 0, ?, ?)`,
      ).run(now, now);
    });
    assert.throws(() => {
      db.prepare(
        `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
         VALUES ('2026-12-26', 7, 1, 4, 1, 0, ?, ?)`,
      ).run(now, now);
    });
  });

  test('D-3', 'is_initial = 1 with non-NULL date rejected by CHECK', () => {
    assert.throws(() => {
      db.prepare(
        `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
         VALUES ('2026-12-26', 7, 2, 1, 1, 1, ?, ?)`,
      ).run(now, now);
    });
  });

  test('D-4', 'Duplicate (date, hizb, thumn, portion) rejected by unique index', () => {
    db.prepare(
      `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
       VALUES ('2026-12-26', 7, 1, 3, 1, 0, ?, ?)`,
    ).run(now, now);
    assert.throws(() => {
      db.prepare(
        `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
         VALUES ('2026-12-26', 7, 1, 3, 0, 0, ?, ?)`,
      ).run(now, now);
    });
  });

  test('D-5', 'Duplicate initial (hizb, thumn, portion) rejected by unique index', () => {
    assert.throws(() => {
      db.prepare(
        `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
         VALUES (NULL, 7, 1, 1, 1, 1, ?, ?)`,
      ).run(now, now);
    });
  });

  test('D-6', 'Foreign key cascade deletes revision_hizbs and transaction rollback preserves state', () => {
    db.exec('BEGIN');
    const res = db
      .prepare(
        `INSERT INTO revision_sessions (date, session_type, completed, created_at, updated_at)
         VALUES ('2026-12-26', 'daily', 0, ?, ?)`,
      )
      .run(now, now);
    db.prepare(
      `INSERT INTO revision_hizbs (revision_session_id, hizb_number, sort_order, completed)
       VALUES (?, 1, 0, 1)`,
    ).run(res.lastInsertRowid);
    db.exec('ROLLBACK');
    assert.equal(db.prepare('SELECT COUNT(*) as c FROM revision_sessions').get().c, 0);
    assert.equal(db.prepare('SELECT COUNT(*) as c FROM revision_hizbs').get().c, 0);

    // Verify ON DELETE CASCADE on committed session
    const s = db
      .prepare(
        `INSERT INTO revision_sessions (date, session_type, completed, created_at, updated_at)
         VALUES ('2026-12-26', 'daily', 0, ?, ?)`,
      )
      .run(now, now);
    db.prepare(
      `INSERT INTO revision_hizbs (revision_session_id, hizb_number, sort_order, completed)
       VALUES (?, 1, 0, 0), (?, 2, 1, 0)`,
    ).run(s.lastInsertRowid, s.lastInsertRowid);
    db.prepare('DELETE FROM revision_sessions WHERE id = ?').run(s.lastInsertRowid);
    assert.equal(db.prepare('SELECT COUNT(*) as c FROM revision_hizbs').get().c, 0);
  });

  // ── 6.3 Hifd Progress & Calendar Status Rules ─────────────────────────────
  test('H-1/H-2', 'Next memorization task advances portion → thumn → hizb sequentially', () => {
    assert.deepEqual(mushaf.getNextMemorizationTask({ hizb: 7, thumn: 1, portion: 3 }), {
      hizb: 7,
      thumn: 2,
      portion: 1,
      page: 52,
    });
    assert.deepEqual(mushaf.getNextMemorizationTask({ hizb: 7, thumn: 2, portion: 1 }), {
      hizb: 7,
      thumn: 2,
      portion: 2,
      page: 52,
    });
    assert.deepEqual(mushaf.getNextMemorizationTask({ hizb: 7, thumn: 8, portion: 3 }), {
      hizb: 8,
      thumn: 1,
      portion: 1,
      page: 59,
    });
  });

  test('H-3', 'Undone row alone with dailyTarget=1 produces GRAY (none), NOT orange', () => {
    const recs = [
      { id: 1, date: '2026-12-26', hizb_number: 7, thumn_number: 1, portion_number: 3, completed: 0, is_initial: 0, created_at: now, updated_at: now },
    ];
    assert.equal(hifd.computeHifdDaySummary('2026-12-26', recs, 1).status, 'none');
  });

  test('H-4/H-5/H-6', 'Calendar status: 1/2=orange, 2/2=green, 0+undone=gray', () => {
    assert.equal(hifd.computeHifdDayStatus(0, 2), 'none');
    assert.equal(hifd.computeHifdDayStatus(1, 2), 'partial');
    assert.equal(hifd.computeHifdDayStatus(2, 2), 'complete');
    assert.equal(hifd.computeHifdDayStatus(3, 2), 'complete');
    const recs = [
      { id: 1, date: '2026-12-25', hizb_number: 7, thumn_number: 2, portion_number: 1, completed: 0, is_initial: 0, created_at: now, updated_at: now },
    ];
    assert.equal(hifd.computeHifdDaySummary('2026-12-25', recs, 2).status, 'none');
  });

  test('H-7/H-8', 'Initial rows excluded from weekly stats; week runs Monday→Sunday', () => {
    const bounds = dateUtil.getWeekBoundsMondayToSunday('2026-12-26'); // Saturday
    assert.equal(bounds.weekStart, '2026-12-21'); // Monday
    assert.equal(bounds.weekEnd, '2026-12-27'); // Sunday

    const recs = [
      { date: null, hizb_number: 7, thumn_number: 1, portion_number: 1, completed: 1, is_initial: 1 },
      { date: null, hizb_number: 7, thumn_number: 1, portion_number: 2, completed: 1, is_initial: 1 },
      { date: '2026-12-26', hizb_number: 7, thumn_number: 1, portion_number: 3, completed: 1, is_initial: 0 },
    ];
    const weekly = hifd.computeWeeklyMemorizationProgress('2026-12-26', recs, 2, false);
    assert.equal(weekly.completedPortions, 1); // ONLY the dated portion 3 counts!
    assert.equal(weekly.targetPortions, 6);
    assert.equal(weekly.completedThumnsInWeek, 1); // Thumn 1 reached 3/3!
    assert.equal(weekly.sundayComprehensiveDone, false);

    const overall = hifd.computeOverallHifdProgress(6, { hizb: 7, thumn: 1 }, recs);
    assert.equal(overall.completedThumns, 49); // 48 baseline + 1 completed Thumn
    assert.equal(overall.completedPortions, 147);
  });

  test('H-9', 'Completing (60, 8, 3) returns null (Khatm complete)', () => {
    assert.equal(mushaf.getNextMemorizationTask({ hizb: 60, thumn: 8, portion: 3 }), null);
  });

  // ── 6.4 Baseline Editing Preview Contract ─────────────────────────────────
  test('B-1', 'Increase baseline 6→8 previews added [7,8] and advances current to (9,1,1)', () => {
    const preview = hifd.buildBaselineChangePreview(6, 8, mushaf.buildPosition(7, 1, 3), []);
    assert.equal(preview.direction, 'increase');
    assert.deepEqual(preview.addedHizbs, [7, 8]);
    assert.equal(preview.willAdvanceCurrentPosition, true);
    assert.deepEqual(preview.nextPosition, { hizb: 9, thumn: 1, portion: 1, page: 67 });
  });

  test('B-2', 'Decrease baseline 6→4 warns about [5,6] without altering current position', () => {
    const pos = mushaf.buildPosition(7, 1, 3);
    const preview = hifd.buildBaselineChangePreview(6, 4, pos, []);
    assert.equal(preview.direction, 'decrease');
    assert.deepEqual(preview.removedFromBaseline, [5, 6]);
    assert.deepEqual(preview.stillMemorizedByRecords, []);
    assert.equal(preview.willAdvanceCurrentPosition, false);
    assert.deepEqual(preview.nextPosition, pos);
  });

  test('B-3', 'Decrease baseline keeps Hizb 7 if all 24 portions exist in records', () => {
    const hizb7Records = [];
    for (let t = 1; t <= 8; t++) {
      for (let p = 1; p <= 3; p++) {
        hizb7Records.push({ hizb_number: 7, thumn_number: t, portion_number: p, completed: 1 });
      }
    }
    const preview = hifd.buildBaselineChangePreview(7, 6, mushaf.buildPosition(8, 1, 1), hizb7Records);
    assert.deepEqual(preview.removedFromBaseline, [7]);
    assert.deepEqual(preview.stillMemorizedByRecords, [7]);
  });

  test('B-4', 'Invalid baseline values rejected', () => {
    assert.throws(() => hifd.buildBaselineChangePreview(6, -1, mushaf.buildPosition(7, 1, 3), []));
    assert.throws(() => hifd.buildBaselineChangePreview(6, 61, mushaf.buildPosition(7, 1, 3), []));
  });

  // ── 6.5 Moraja3a Revision Rotation ────────────────────────────────────────
  test('R-1', '6 memorized Hizbs rotate (1,2) → (3,4) → (5,6) → (1,2)', () => {
    const pool = [1, 2, 3, 4, 5, 6];
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, null, 2), [1, 2]);
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, 2, 2), [3, 4]);
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, 4, 2), [5, 6]);
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, 6, 2), [1, 2]);
  });

  test('R-2', 'Missed days continue sequentially right after last assigned Hizb', () => {
    // Sat assigned (5,6); skipped Sun, Mon, Tue; Wed uses lastAssigned=6 → (1,2)
    const pool = [1, 2, 3, 4, 5, 6];
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, 6, 2), [1, 2]);
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, 4, 2), [5, 6]);
  });

  test('R-3', 'Odd pool of 5 Hizbs wraps seamlessly (1,2) → (3,4) → (5,1) → (2,3) → (4,5)', () => {
    const pool = [1, 2, 3, 4, 5];
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, null, 2), [1, 2]);
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, 2, 2), [3, 4]);
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, 4, 2), [5, 1]);
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, 1, 2), [2, 3]);
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, 3, 2), [4, 5]);
    assert.deepEqual(moraja.selectNextRevisionHizbs(pool, 5, 2), [1, 2]);
  });

  test('R-4', 'Newly completed Hizb 7 immediately joins after Hizb 6 as (7,1)', () => {
    const updatedPool = [1, 2, 3, 4, 5, 6, 7];
    assert.deepEqual(moraja.selectNextRevisionHizbs(updatedPool, 6, 2), [7, 1]);
  });

  test('R-6/R-7', 'Pool size 0 returns [], pool size 1 returns [1] without duplicating', () => {
    assert.deepEqual(moraja.selectNextRevisionHizbs([], null, 2), []);
    assert.deepEqual(moraja.selectNextRevisionHizbs([1], null, 2), [1]);
    assert.deepEqual(moraja.selectNextRevisionHizbs([1], 1, 2), [1]);
  });

  test('R-8', 'Sunday comprehensive revision day detected correctly', () => {
    assert.equal(moraja.isComprehensiveRevisionDay('2026-12-27', 0), true); // Sunday
    assert.equal(moraja.isComprehensiveRevisionDay('2026-12-28', 0), false); // Monday
  });

  // ── 6.6 Monthly Wird & Boundaries ─────────────────────────────────────────
  test('W-1..W-4', 'Wird formula: Day 1=[1,2], Day 2=[3,4], Day 30=[59,60], Day 31=[1,2]', () => {
    assert.deepEqual(wird.calculateMonthlyWirdHizbs('2026-12-01', 2), [1, 2]);
    assert.deepEqual(wird.calculateMonthlyWirdHizbs('2026-12-02', 2), [3, 4]);
    assert.deepEqual(wird.calculateMonthlyWirdHizbs('2026-12-30', 2), [59, 60]);
    assert.deepEqual(wird.calculateMonthlyWirdHizbs('2026-12-31', 2), [1, 2]);
  });

  test('W-5', 'Year boundary Dec 31 → Jan 1 resets cleanly', () => {
    assert.deepEqual(wird.calculateMonthlyWirdHizbs('2026-12-31', 2), [1, 2]);
    assert.deepEqual(wird.calculateMonthlyWirdHizbs('2027-01-01', 2), [1, 2]);
  });

  test('W-6', 'Leap year 2028 Feb 28 → Feb 29 → Mar 1', () => {
    assert.deepEqual(wird.calculateMonthlyWirdHizbs('2028-02-28', 2), [55, 56]);
    assert.deepEqual(wird.calculateMonthlyWirdHizbs('2028-02-29', 2), [57, 58]);
    assert.deepEqual(wird.calculateMonthlyWirdHizbs('2028-03-01', 2), [1, 2]);
    assert.equal(dateUtil.isValidIsoDate('2028-02-29'), true);
    assert.equal(dateUtil.isValidIsoDate('2026-02-29'), false);
  });

  test('W-7', 'Wird partial/complete/none status', () => {
    assert.equal(wird.computeWirdDayStatus([{ completed: false }, { completed: false }]), 'none');
    assert.equal(wird.computeWirdDayStatus([{ completed: true }, { completed: false }]), 'partial');
    assert.equal(wird.computeWirdDayStatus([{ completed: true }, { completed: true }]), 'complete');
  });

  // ── 6.7 Dates & Backup Validation ─────────────────────────────────────────
  test('T-1', 'Local date arithmetic handles month & year rollovers', () => {
    assert.equal(dateUtil.addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(dateUtil.addDays('2028-02-28', 1), '2028-02-29');
    assert.equal(dateUtil.addDays('2028-02-29', 1), '2028-03-01');
    assert.equal(dateUtil.shiftMonthKey('2026-12', 1), '2027-01');
    assert.equal(dateUtil.shiftMonthKey('2027-01', -1), '2026-12');
  });

  test('T-2/T-3', 'Backup validator accepts valid payload and rejects malformed / invalid bounds', () => {
    const valid = {
      app: quran.APP_IDENTIFIER,
      backupVersion: 1,
      schemaVersion: 1,
      createdAt: now,
      settings: {
        id: 1,
        baseline_memorized_hizbs: 6,
        current_hizb: 7,
        current_thumn: 1,
        current_portion: 3,
        weekly_thumn_target: 2,
        portions_per_thumn: 3,
        daily_portions_target: 1,
        comprehensive_revision_day: 0,
        revision_hizbs_per_day: 2,
        wird_hizbs_per_day: 2,
        language: 'ar',
        theme: 'dark',
        created_at: now,
        updated_at: now,
      },
      memorizationRecords: [
        { id: 1, date: null, hizb_number: 7, thumn_number: 1, portion_number: 1, completed: 1, is_initial: 1, created_at: now, updated_at: now },
      ],
      revisionSessions: [
        { id: 1, date: '2026-12-26', session_type: 'daily', completed: 0, created_at: now, updated_at: now },
      ],
      revisionHizbs: [
        { id: 1, revision_session_id: 1, hizb_number: 1, sort_order: 0, completed: 0 },
      ],
      wirdSessions: [],
      wirdHizbs: [],
    };
    assert.equal(backup.validateBackupJson(JSON.stringify(valid)).valid, true);
    assert.equal(backup.validateBackupJson('{not json').valid, false);
    assert.equal(backup.validateBackupJson(JSON.stringify({ ...valid, backupVersion: 99 })).valid, false);
    assert.equal(
      backup.validateBackupJson(
        JSON.stringify({
          ...valid,
          memorizationRecords: [{ ...valid.memorizationRecords[0], portion_number: 4 }],
        }),
      ).valid,
      false,
    );
    assert.equal(
      backup.validateBackupJson(
        JSON.stringify({
          ...valid,
          revisionHizbs: [{ ...valid.revisionHizbs[0], revision_session_id: 999 }],
        }),
      ).valid,
      false,
    );
    // Regression: future schemaVersion rejected
    assert.equal(
      backup.validateBackupJson(JSON.stringify({ ...valid, schemaVersion: 99 })).valid,
      false,
    );
    // Regression: duplicate IDs & business keys rejected
    assert.equal(
      backup.validateBackupJson(
        JSON.stringify({
          ...valid,
          revisionSessions: [
            valid.revisionSessions[0],
            { ...valid.revisionSessions[0], id: 2 },
          ],
        }),
      ).valid,
      false,
    );
    assert.equal(
      backup.validateBackupJson(
        JSON.stringify({
          ...valid,
          revisionHizbs: [
            valid.revisionHizbs[0],
            { ...valid.revisionHizbs[0], id: 2 },
          ],
        }),
      ).valid,
      false,
    );
    assert.equal(
      backup.validateBackupJson(
        JSON.stringify({
          ...valid,
          wirdSessions: [
            { id: 1, date: '2026-12-26', month_key: '2026-12', created_at: now, updated_at: now },
            { id: 2, date: '2026-12-26', month_key: '2026-12', created_at: now, updated_at: now },
          ],
        }),
      ).valid,
      false,
    );
  });

  // ── 6.8 Regression Tests from QA Audit ────────────────────────────────────
  test('QA-1', 'Revision cycle progress advances cleanly into cycle 2 (never stuck at 100%)', () => {
    const pool = [1, 2, 3, 4, 5, 6];
    assert.deepEqual(moraja.computeRevisionCycleProgress(pool, []), {
      poolSize: 6,
      completedCount: 0,
      percentage: 0,
      nextHizbNumber: 1,
    });
    assert.deepEqual(moraja.computeRevisionCycleProgress(pool, [1, 2]), {
      poolSize: 6,
      completedCount: 2,
      percentage: 33,
      nextHizbNumber: 3,
    });
    // Completing full cycle 1 shows 6/6 (100%)
    assert.deepEqual(moraja.computeRevisionCycleProgress(pool, [1, 2, 3, 4, 5, 6]), {
      poolSize: 6,
      completedCount: 6,
      percentage: 100,
      nextHizbNumber: 1,
    });
    // Starting cycle 2 resets cleanly to 2/6 (33%)
    assert.deepEqual(moraja.computeRevisionCycleProgress(pool, [1, 2, 3, 4, 5, 6, 1, 2]), {
      poolSize: 6,
      completedCount: 2,
      percentage: 33,
      nextHizbNumber: 3,
    });
  });

  test('QA-2', 'File-backed SQLite persists Hifd, Moraja3a, Wird, and settings across reopen', () => {
    const dbFile = join(outDir, 'persist-test.db');
    const db1 = new DatabaseSync(dbFile);
    db1.exec('PRAGMA foreign_keys = ON;');
    for (const stmt of SCHEMA_V1_STATEMENTS) db1.exec(stmt);
    db1.prepare(
      `INSERT INTO settings (
        id, baseline_memorized_hizbs, current_hizb, current_thumn, current_portion,
        weekly_thumn_target, portions_per_thumn, daily_portions_target,
        comprehensive_revision_day, revision_hizbs_per_day, wird_hizbs_per_day,
        language, theme, created_at, updated_at
      ) VALUES (1, 6, 7, 1, 3, 3, 3, 2, 0, 2, 2, 'ar', 'light', ?, ?)`,
    ).run(now, now);
    db1.prepare(
      `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
       VALUES ('2026-12-26', 7, 1, 3, 1, 0, ?, ?)`,
    ).run(now, now);
    const rs = db1.prepare(
      `INSERT INTO revision_sessions (date, session_type, completed, created_at, updated_at)
       VALUES ('2026-12-26', 'daily', 1, ?, ?)`,
    ).run(now, now);
    db1.prepare(
      `INSERT INTO revision_hizbs (revision_session_id, hizb_number, sort_order, completed)
       VALUES (?, 1, 0, 1), (?, 2, 1, 1)`,
    ).run(rs.lastInsertRowid, rs.lastInsertRowid);
    const ws = db1.prepare(
      `INSERT INTO wird_sessions (date, month_key, created_at, updated_at)
       VALUES ('2026-12-26', '2026-12', ?, ?)`,
    ).run(now, now);
    db1.prepare(
      `INSERT INTO wird_hizbs (wird_session_id, hizb_number, sort_order, completed)
       VALUES (?, 51, 0, 1), (?, 52, 1, 0)`,
    ).run(ws.lastInsertRowid, ws.lastInsertRowid);
    db1.close();

    // Reopen database from disk (simulates app restart)
    const db2 = new DatabaseSync(dbFile);
    db2.exec('PRAGMA foreign_keys = ON;');
    const s2 = db2.prepare('SELECT * FROM settings WHERE id = 1').get();
    assert.equal(s2.weekly_thumn_target, 3);
    assert.equal(s2.daily_portions_target, 2);
    assert.equal(s2.theme, 'light');
    assert.equal(db2.prepare('SELECT COUNT(*) as c FROM memorization_records').get().c, 1);
    assert.equal(db2.prepare('SELECT COUNT(*) as c FROM revision_hizbs WHERE completed = 1').get().c, 2);
    assert.equal(db2.prepare('SELECT COUNT(*) as c FROM wird_hizbs WHERE completed = 1').get().c, 1);
    db2.close();
  });

  test('QA-3', 'Mid-import failure rolls back completely leaving prior data intact', () => {
    const dbR = new DatabaseSync(':memory:');
    dbR.exec('PRAGMA foreign_keys = ON;');
    for (const stmt of SCHEMA_V1_STATEMENTS) dbR.exec(stmt);
    dbR.prepare(
      `INSERT INTO settings (
        id, baseline_memorized_hizbs, current_hizb, current_thumn, current_portion,
        weekly_thumn_target, portions_per_thumn, daily_portions_target,
        comprehensive_revision_day, revision_hizbs_per_day, wird_hizbs_per_day,
        language, theme, created_at, updated_at
      ) VALUES (1, 6, 7, 1, 3, 2, 3, 1, 0, 2, 2, 'ar', 'dark', ?, ?)`,
    ).run(now, now);

    assert.throws(() => {
      dbR.exec('BEGIN');
      try {
        dbR.exec('DELETE FROM settings;');
        dbR.prepare(
          `INSERT INTO settings (
            id, baseline_memorized_hizbs, current_hizb, current_thumn, current_portion,
            weekly_thumn_target, portions_per_thumn, daily_portions_target,
            comprehensive_revision_day, revision_hizbs_per_day, wird_hizbs_per_day,
            language, theme, created_at, updated_at
          ) VALUES (1, 10, 11, 1, 1, 2, 3, 1, 0, 2, 2, 'ar', 'dark', ?, ?)`,
        ).run(now, now);
        // Force FK error mid-import
        dbR.prepare(
          `INSERT INTO revision_hizbs (revision_session_id, hizb_number, sort_order, completed)
           VALUES (99999, 1, 0, 1)`,
        ).run();
        dbR.exec('COMMIT');
      } catch (err) {
        dbR.exec('ROLLBACK');
        throw err;
      }
    });

    const after = dbR.prepare('SELECT * FROM settings WHERE id = 1').get();
    assert.equal(after.baseline_memorized_hizbs, 6);
    assert.equal(after.current_hizb, 7);
    dbR.close();
  });

  test('QA-4', 'Realistic 7-day Hifd + Moraja3a + Wird workflow simulation', () => {
    const completedSet = new Set(['7:1:1', '7:1:2']);
    let pos = mushaf.buildPosition(7, 1, 3);
    // Complete 6 portions Mon→Sat: (7,1,3), (7,2,1..3), (7,3,1..2) → next pending is (7,3,3)
    const dates = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'];
    const weekRecords = [
      { date: null, hizb_number: 7, thumn_number: 1, portion_number: 1, completed: 1, is_initial: 1 },
      { date: null, hizb_number: 7, thumn_number: 1, portion_number: 2, completed: 1, is_initial: 1 },
    ];
    for (const d of dates) {
      completedSet.add(`${pos.hizb}:${pos.thumn}:${pos.portion}`);
      weekRecords.push({
        date: d,
        hizb_number: pos.hizb,
        thumn_number: pos.thumn,
        portion_number: pos.portion,
        completed: 1,
        is_initial: 0,
      });
      pos = mushaf.getNextMemorizationTask(pos);
    }
    assert.deepEqual(pos, { hizb: 7, thumn: 3, portion: 3, page: 53 });
    const weekly = hifd.computeWeeklyMemorizationProgress('2026-12-26', weekRecords, 2, true);
    assert.equal(weekly.completedPortions, 6);
    assert.equal(weekly.completedThumnsInWeek, 2); // Thumn 1 & Thumn 2 finished!
    assert.equal(weekly.sundayComprehensiveDone, true);

    // Verify revision rotation never includes partially memorized Hizb 7
    const pool = hifd.computeFullyMemorizedHizbs(6, weekRecords);
    assert.deepEqual(pool, [1, 2, 3, 4, 5, 6]);
    let last = null;
    const revAssignments = [];
    for (let i = 0; i < 6; i++) {
      const assigned = moraja.selectNextRevisionHizbs(pool, last, 2);
      revAssignments.push(assigned);
      last = assigned[assigned.length - 1];
    }
    assert.deepEqual(revAssignments, [
      [1, 2],
      [3, 4],
      [5, 6],
      [1, 2],
      [3, 4],
      [5, 6],
    ]);
  });

  // ── 6.9 UX Improvement Tests (Today-Only Pinning & Undo & Idempotency) ────
  test('UX-1', 'Before completion, today Hifd assignment shows pending (7,1,3)', () => {
    const records = [
      { id: 1, date: null, hizb_number: 7, thumn_number: 1, portion_number: 1, completed: 1, is_initial: 1, created_at: now, updated_at: now },
      { id: 2, date: null, hizb_number: 7, thumn_number: 1, portion_number: 2, completed: 1, is_initial: 1, created_at: now, updated_at: now },
    ];
    const assigned = hifd.resolveTodayHifdAssignment({
      today: '2026-12-26',
      currentPosition: mushaf.buildPosition(7, 1, 3),
      dailyTarget: 1,
      khatmCompleted: false,
      allRecords: records,
    });
    assert.equal(assigned.isComplete, false);
    assert.equal(assigned.status, 'none');
    assert.deepEqual(assigned.displayPosition, { hizb: 7, thumn: 1, portion: 3, page: 51 });
    assert.deepEqual(assigned.pendingTask, { hizb: 7, thumn: 1, portion: 3, page: 51 });
    assert.equal(assigned.items.length, 1);
    assert.equal(assigned.items[0].completed, false);
  });

  test('UX-2', 'After completing today Hifd task, display stays pinned to (7,1,3) even though internal pointer advanced to (7,2,1)', () => {
    const records = [
      { id: 1, date: null, hizb_number: 7, thumn_number: 1, portion_number: 1, completed: 1, is_initial: 1, created_at: now, updated_at: now },
      { id: 2, date: null, hizb_number: 7, thumn_number: 1, portion_number: 2, completed: 1, is_initial: 1, created_at: now, updated_at: now },
      { id: 3, date: '2026-12-26', hizb_number: 7, thumn_number: 1, portion_number: 3, completed: 1, is_initial: 0, created_at: now, updated_at: now },
    ];
    const assigned = hifd.resolveTodayHifdAssignment({
      today: '2026-12-26',
      currentPosition: mushaf.buildPosition(7, 2, 1), // internal pointer already moved!
      dailyTarget: 1,
      khatmCompleted: false,
      allRecords: records,
    });
    assert.equal(assigned.isComplete, true);
    assert.equal(assigned.status, 'complete');
    assert.equal(assigned.pendingTask, null); // MUST NOT show tomorrow's (7,2,1)
    assert.deepEqual(assigned.displayPosition, { hizb: 7, thumn: 1, portion: 3, page: 51 });
    assert.equal(assigned.items.length, 1);
    assert.equal(assigned.items[0].completed, true);
    assert.equal(assigned.items[0].recordId, 3);
  });

  test('UX-3', 'Next local day automatically shows internal pointer (7,2,1) as pending', () => {
    const records = [
      { id: 1, date: null, hizb_number: 7, thumn_number: 1, portion_number: 1, completed: 1, is_initial: 1, created_at: now, updated_at: now },
      { id: 2, date: null, hizb_number: 7, thumn_number: 1, portion_number: 2, completed: 1, is_initial: 1, created_at: now, updated_at: now },
      { id: 3, date: '2026-12-26', hizb_number: 7, thumn_number: 1, portion_number: 3, completed: 1, is_initial: 0, created_at: now, updated_at: now },
    ];
    const tomorrow = hifd.resolveTodayHifdAssignment({
      today: '2026-12-27',
      currentPosition: mushaf.buildPosition(7, 2, 1),
      dailyTarget: 1,
      khatmCompleted: false,
      allRecords: records,
    });
    assert.equal(tomorrow.isComplete, false);
    assert.equal(tomorrow.status, 'none');
    assert.deepEqual(tomorrow.displayPosition, { hizb: 7, thumn: 2, portion: 1, page: 52 });
  });

  test('UX-4', 'Undoing today completion keeps (7,1,3) as pending today instead of jumping to (7,2,1)', () => {
    const records = [
      { id: 3, date: '2026-12-26', hizb_number: 7, thumn_number: 1, portion_number: 3, completed: 0, is_initial: 0, created_at: now, updated_at: now },
    ];
    const assigned = hifd.resolveTodayHifdAssignment({
      today: '2026-12-26',
      currentPosition: mushaf.buildPosition(7, 2, 1),
      dailyTarget: 1,
      khatmCompleted: false,
      allRecords: records,
    });
    assert.equal(assigned.isComplete, false);
    assert.equal(assigned.status, 'none'); // gray per Hifd rule
    assert.deepEqual(assigned.pendingTask, { hizb: 7, thumn: 1, portion: 3, page: 51 });
    assert.deepEqual(assigned.displayPosition, { hizb: 7, thumn: 1, portion: 3, page: 51 });
  });

  test('UX-5', 'Multi-portion dailyTarget=2 shows 1 done + 1 pending, then pins both done without showing 3rd', () => {
    const partialRecords = [
      { id: 10, date: '2026-12-26', hizb_number: 7, thumn_number: 2, portion_number: 1, completed: 1, is_initial: 0, created_at: now, updated_at: now },
    ];
    const mid = hifd.resolveTodayHifdAssignment({
      today: '2026-12-26',
      currentPosition: mushaf.buildPosition(7, 2, 2),
      dailyTarget: 2,
      khatmCompleted: false,
      allRecords: partialRecords,
    });
    assert.equal(mid.status, 'partial');
    assert.equal(mid.items.length, 2);
    assert.equal(mid.items[0].completed, true);
    assert.deepEqual(mid.items[1].position, { hizb: 7, thumn: 2, portion: 2, page: 52 });
    assert.equal(mid.items[1].completed, false);

    const fullRecords = [
      ...partialRecords,
      { id: 11, date: '2026-12-26', hizb_number: 7, thumn_number: 2, portion_number: 2, completed: 1, is_initial: 0, created_at: now, updated_at: now },
    ];
    const done = hifd.resolveTodayHifdAssignment({
      today: '2026-12-26',
      currentPosition: mushaf.buildPosition(7, 2, 3), // internal pointer moved to portion 3
      dailyTarget: 2,
      khatmCompleted: false,
      allRecords: fullRecords,
    });
    assert.equal(done.status, 'complete');
    assert.equal(done.isComplete, true);
    assert.equal(done.pendingTask, null); // MUST NOT show portion 3 today
    assert.equal(done.items.length, 2);
    assert.deepEqual(done.displayPosition, { hizb: 7, thumn: 2, portion: 2, page: 52 });
  });

  test('UX-6', 'Cancel leaves DB unchanged & duplicate confirmation does not create duplicate row', () => {
    const dbU = new DatabaseSync(':memory:');
    dbU.exec('PRAGMA foreign_keys = ON;');
    for (const stmt of SCHEMA_V1_STATEMENTS) dbU.exec(stmt);

    // Cancel path: nothing inserted
    assert.equal(dbU.prepare('SELECT COUNT(*) as c FROM memorization_records').get().c, 0);

    // Confirm once
    dbU.prepare(
      `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
       VALUES ('2026-12-26', 7, 1, 3, 1, 0, ?, ?)`,
    ).run(now, now);
    // Repeated confirm attempt cannot insert duplicate
    assert.throws(() => {
      dbU.prepare(
        `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
         VALUES ('2026-12-26', 7, 1, 3, 1, 0, ?, ?)`,
      ).run(now, now);
    });
    assert.equal(dbU.prepare('SELECT COUNT(*) as c FROM memorization_records').get().c, 1);
    dbU.close();
  });

  // ── 6.10 Production Backup/Restore & Concurrency Tests ────────────────────
  function restorePayloadIntoDb(targetDb, payload) {
    const s = payload.settings;
    targetDb.exec('BEGIN');
    try {
      targetDb.exec('DELETE FROM wird_hizbs;');
      targetDb.exec('DELETE FROM wird_sessions;');
      targetDb.exec('DELETE FROM revision_hizbs;');
      targetDb.exec('DELETE FROM revision_sessions;');
      targetDb.exec('DELETE FROM memorization_records;');
      targetDb.exec('DELETE FROM settings;');

      targetDb.prepare(
        `INSERT INTO settings (
          id, baseline_memorized_hizbs, current_hizb, current_thumn, current_portion,
          weekly_thumn_target, portions_per_thumn, daily_portions_target,
          comprehensive_revision_day, revision_hizbs_per_day, wird_hizbs_per_day,
          notifications_enabled, first_reminder_time, second_reminder_time,
          language, theme, created_at, updated_at
        ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        s.baseline_memorized_hizbs, s.current_hizb, s.current_thumn, s.current_portion,
        s.weekly_thumn_target, s.portions_per_thumn, s.daily_portions_target,
        s.comprehensive_revision_day, s.revision_hizbs_per_day, s.wird_hizbs_per_day,
        s.notifications_enabled ?? 1, s.first_reminder_time ?? '22:00', s.second_reminder_time ?? '23:00',
        s.language, s.theme, s.created_at, s.updated_at,
      );
      for (const r of payload.memorizationRecords) {
        targetDb.prepare(
          `INSERT INTO memorization_records (
            id, date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(r.id, r.date, r.hizb_number, r.thumn_number, r.portion_number, r.completed, r.is_initial, r.created_at, r.updated_at);
      }
      for (const r of payload.revisionSessions) {
        targetDb.prepare(
          `INSERT INTO revision_sessions (id, date, session_type, completed, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        ).run(r.id, r.date, r.session_type, r.completed, r.created_at, r.updated_at);
      }
      for (const r of payload.revisionHizbs) {
        targetDb.prepare(
          `INSERT INTO revision_hizbs (id, revision_session_id, hizb_number, sort_order, completed)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(r.id, r.revision_session_id, r.hizb_number, r.sort_order, r.completed);
      }
      for (const r of payload.wirdSessions) {
        targetDb.prepare(
          `INSERT INTO wird_sessions (id, date, month_key, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(r.id, r.date, r.month_key, r.created_at, r.updated_at);
      }
      for (const r of payload.wirdHizbs) {
        targetDb.prepare(
          `INSERT INTO wird_hizbs (id, wird_session_id, hizb_number, sort_order, completed)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(r.id, r.wird_session_id, r.hizb_number, r.sort_order, r.completed);
      }
      targetDb.exec('COMMIT');
    } catch (err) {
      targetDb.exec('ROLLBACK');
      throw err;
    }
  }

  test('PROD-1', 'End-to-end backup export → JSON validate → isolated DB restore matches originals', () => {
    const srcDb = new DatabaseSync(':memory:');
    srcDb.exec('PRAGMA foreign_keys = ON;');
    applySchemaLatest(srcDb);

    srcDb.prepare(
      `INSERT INTO settings (
        id, baseline_memorized_hizbs, current_hizb, current_thumn, current_portion,
        weekly_thumn_target, portions_per_thumn, daily_portions_target,
        comprehensive_revision_day, revision_hizbs_per_day, wird_hizbs_per_day,
        notifications_enabled, first_reminder_time, second_reminder_time,
        language, theme, created_at, updated_at
      ) VALUES (1, 6, 7, 2, 2, 2, 3, 1, 0, 2, 2, 1, '21:30', '22:45', 'ar', 'dark', ?, ?)`,
    ).run(now, now);
    srcDb.prepare(
      `INSERT INTO memorization_records (date, hizb_number, thumn_number, portion_number, completed, is_initial, created_at, updated_at)
       VALUES (NULL, 7, 1, 1, 1, 1, ?, ?), (NULL, 7, 1, 2, 1, 1, ?, ?), ('2026-12-26', 7, 1, 3, 1, 0, ?, ?), ('2026-12-27', 7, 2, 1, 1, 0, ?, ?)`,
    ).run(now, now, now, now, now, now, now, now);
    const rs = srcDb.prepare(
      `INSERT INTO revision_sessions (date, session_type, completed, created_at, updated_at) VALUES ('2026-12-26', 'daily', 0, ?, ?)`,
    ).run(now, now);
    srcDb.prepare(
      `INSERT INTO revision_hizbs (revision_session_id, hizb_number, sort_order, completed) VALUES (?, 1, 0, 1), (?, 2, 1, 0)`,
    ).run(rs.lastInsertRowid, rs.lastInsertRowid);
    srcDb.prepare(
      `INSERT INTO revision_sessions (date, session_type, completed, created_at, updated_at) VALUES ('2026-12-27', 'comprehensive', 1, ?, ?)`,
    ).run(now, now);
    const ws = srcDb.prepare(
      `INSERT INTO wird_sessions (date, month_key, created_at, updated_at) VALUES ('2026-12-26', '2026-12', ?, ?)`,
    ).run(now, now);
    srcDb.prepare(
      `INSERT INTO wird_hizbs (wird_session_id, hizb_number, sort_order, completed) VALUES (?, 51, 0, 1), (?, 52, 1, 1)`,
    ).run(ws.lastInsertRowid, ws.lastInsertRowid);

    const exported = {
      app: quran.APP_IDENTIFIER,
      backupVersion: 1,
      schemaVersion: 1,
      createdAt: now,
      settings: srcDb.prepare('SELECT * FROM settings WHERE id = 1').get(),
      memorizationRecords: srcDb.prepare('SELECT * FROM memorization_records ORDER BY id').all(),
      revisionSessions: srcDb.prepare('SELECT * FROM revision_sessions ORDER BY id').all(),
      revisionHizbs: srcDb.prepare('SELECT * FROM revision_hizbs ORDER BY id').all(),
      wirdSessions: srcDb.prepare('SELECT * FROM wird_sessions ORDER BY id').all(),
      wirdHizbs: srcDb.prepare('SELECT * FROM wird_hizbs ORDER BY id').all(),
    };
    const json = JSON.stringify(exported, null, 2);
    const validation = backup.validateBackupJson(json);
    assert.equal(validation.valid, true);

    const dstDb = new DatabaseSync(':memory:');
    dstDb.exec('PRAGMA foreign_keys = ON;');
    applySchemaLatest(dstDb);
    restorePayloadIntoDb(dstDb, validation.payload);

    assert.deepEqual(dstDb.prepare('SELECT * FROM settings WHERE id = 1').get(), exported.settings);
    assert.deepEqual(dstDb.prepare('SELECT * FROM memorization_records ORDER BY id').all(), exported.memorizationRecords);
    assert.deepEqual(dstDb.prepare('SELECT * FROM revision_sessions ORDER BY id').all(), exported.revisionSessions);
    assert.deepEqual(dstDb.prepare('SELECT * FROM revision_hizbs ORDER BY id').all(), exported.revisionHizbs);
    assert.deepEqual(dstDb.prepare('SELECT * FROM wird_sessions ORDER BY id').all(), exported.wirdSessions);
    assert.deepEqual(dstDb.prepare('SELECT * FROM wird_hizbs ORDER BY id').all(), exported.wirdHizbs);
    srcDb.close();
    dstDb.close();
  });

  test('PROD-2', 'Real exported Android backup (read-only) validates and restores cleanly in temp DB', () => {
    const raw = readFileSync(join(root, 'backups/quran-tracker-backup-2026-12-26.json'), 'utf8');
    const validation = backup.validateBackupJson(raw);
    assert.equal(validation.valid, true, validation.error);

    const tmpDb = new DatabaseSync(':memory:');
    tmpDb.exec('PRAGMA foreign_keys = ON;');
    applySchemaLatest(tmpDb);
    restorePayloadIntoDb(tmpDb, validation.payload);

    assert.equal(tmpDb.prepare('SELECT current_hizb FROM settings WHERE id = 1').get().current_hizb, 7);
    assert.equal(tmpDb.prepare('SELECT notifications_enabled FROM settings WHERE id = 1').get().notifications_enabled, 1);
    assert.equal(tmpDb.prepare('SELECT first_reminder_time FROM settings WHERE id = 1').get().first_reminder_time, '22:00');
    assert.equal(tmpDb.prepare('SELECT second_reminder_time FROM settings WHERE id = 1').get().second_reminder_time, '23:00');
    assert.equal(tmpDb.prepare('SELECT COUNT(*) as c FROM memorization_records').get().c, 3);
    assert.equal(tmpDb.prepare('SELECT COUNT(*) as c FROM revision_hizbs WHERE completed = 1').get().c, 1);
    assert.equal(tmpDb.prepare('SELECT COUNT(*) as c FROM wird_hizbs').get().c, 2);
    tmpDb.close();
  });

  // ── 6.11 Transaction Mutex Serialization Test ─────────────────────────────
  let inTx = false;
  let overlapDetected = false;
  const fakeDb = {
    async withTransactionAsync(fn) {
      if (inTx) {
        overlapDetected = true;
        throw new Error('cannot start a transaction within a transaction');
      }
      inTx = true;
      try {
        await new Promise((r) => setTimeout(r, 15));
        await fn();
      } finally {
        inTx = false;
      }
    },
  };
  const txResults = await Promise.all([
    runInTransaction(fakeDb, async () => 1),
    runInTransaction(fakeDb, async () => {
      throw new Error('simulated failure');
    }).catch(() => 'recovered'),
    runInTransaction(fakeDb, async () => 3),
    runInTransaction(fakeDb, async () => 4),
  ]);
  assert.equal(overlapDetected, false);
  assert.deepEqual(txResults, [1, 'recovered', 3, 4]);
  passed++;
  console.log('✓ [PROD-3] runInTransaction serializes concurrent calls & recovers after error');

  // ── 6.12 Moraja3a Manual Editing & Rotation Integrity ─────────────────────
  test('REV-EDIT-1', 'validateManualRevisionHizbs rejects duplicates, unmemorized Hizbs, and handles pool size 1', () => {
    assert.equal(moraja.validateManualRevisionHizbs([5, 6], [1, 2, 3, 4, 5, 6], 2).valid, true);
    assert.equal(moraja.validateManualRevisionHizbs([5, 5], [1, 2, 3, 4, 5, 6], 2).valid, false);
    assert.equal(moraja.validateManualRevisionHizbs([5, 7], [1, 2, 3, 4, 5, 6], 2).valid, false);
    assert.equal(moraja.validateManualRevisionHizbs([5], [1, 2, 3, 4, 5, 6], 2).valid, false);
    assert.equal(moraja.validateManualRevisionHizbs([1], [1], 2).valid, true);
    assert.equal(moraja.validateManualRevisionHizbs([1, 2], [1], 2).valid, false);
    assert.equal(moraja.validateManualRevisionHizbs([], [], 2).valid, false);
  });

  test('REV-EDIT-2', 'Manual edit persists across reopen, keeps history untouched, preserves completion & rotates cleanly', () => {
    const revDbFile = join(outDir, 'rev-edit-test.db');
    const rdb = new DatabaseSync(revDbFile);
    rdb.exec('PRAGMA foreign_keys = ON;');
    applySchemaLatest(rdb);

    // Historical day (2026-12-25) assigned [3, 4] both completed
    const hist = rdb.prepare(
      `INSERT INTO revision_sessions (date, session_type, completed, created_at, updated_at) VALUES ('2026-12-25', 'daily', 1, ?, ?)`,
    ).run(now, now);
    rdb.prepare(
      `INSERT INTO revision_hizbs (revision_session_id, hizb_number, sort_order, completed) VALUES (?, 3, 0, 1), (?, 4, 1, 1)`,
    ).run(hist.lastInsertRowid, hist.lastInsertRowid);

    // Today (2026-12-26) initially assigned [1, 2] with Hizb 1 completed
    const tod = rdb.prepare(
      `INSERT INTO revision_sessions (date, session_type, completed, created_at, updated_at) VALUES ('2026-12-26', 'daily', 0, ?, ?)`,
    ).run(now, now);
    rdb.prepare(
      `INSERT INTO revision_hizbs (revision_session_id, hizb_number, sort_order, completed) VALUES (?, 1, 0, 1), (?, 2, 1, 0)`,
    ).run(tod.lastInsertRowid, tod.lastInsertRowid);

    // Simulate updateRevisionSessionHizbs: edit today to [1, 6] → preserves Hizb 1 completed=1, Hizb 6 completed=0
    const editDay = (targetDb, date, newHizbs) => {
      const s = targetDb.prepare('SELECT id FROM revision_sessions WHERE date = ? AND session_type = ?').get(date, 'daily');
      const old = targetDb.prepare('SELECT hizb_number, completed FROM revision_hizbs WHERE revision_session_id = ?').all(s.id);
      const map = new Map(old.map((o) => [o.hizb_number, o.completed]));
      targetDb.prepare('DELETE FROM revision_hizbs WHERE revision_session_id = ?').run(s.id);
      let done = 0;
      newHizbs.forEach((h, i) => {
        const c = map.get(h) ?? 0;
        if (c === 1) done++;
        targetDb.prepare('INSERT INTO revision_hizbs (revision_session_id, hizb_number, sort_order, completed) VALUES (?, ?, ?, ?)').run(s.id, h, i, c);
      });
      targetDb.prepare('UPDATE revision_sessions SET completed = ? WHERE id = ?').run(done === newHizbs.length ? 1 : 0, s.id);
    };

    editDay(rdb, '2026-12-26', [1, 6]);
    rdb.close();

    // Reopen DB (simulates app restart)
    const rdb2 = new DatabaseSync(revDbFile);
    const todRows = rdb2.prepare(
      `SELECT rh.hizb_number, rh.sort_order, rh.completed FROM revision_hizbs rh INNER JOIN revision_sessions rs ON rs.id = rh.revision_session_id WHERE rs.date = '2026-12-26' ORDER BY rh.sort_order ASC`,
    ).all();
    assert.deepEqual(
      todRows.map((r) => [r.hizb_number, r.sort_order, r.completed]),
      [
        [1, 0, 1], // preserved!
        [6, 1, 0], // newly added incomplete!
      ],
    );

    // Historical day 2026-12-25 untouched
    const histRows = rdb2.prepare(
      `SELECT rh.hizb_number, rh.completed FROM revision_hizbs rh INNER JOIN revision_sessions rs ON rs.id = rh.revision_session_id WHERE rs.date = '2026-12-25' ORDER BY rh.sort_order ASC`,
    ).all();
    assert.deepEqual(histRows.map((r) => [r.hizb_number, r.completed]), [[3, 1], [4, 1]]);

    // Edit today to [5, 6] → next daily session rotates cleanly from lastHizb=6 to [1, 2]
    editDay(rdb2, '2026-12-26', [5, 6]);
    const lastBeforeMon = rdb2.prepare(
      `SELECT rh.hizb_number FROM revision_sessions rs INNER JOIN revision_hizbs rh ON rh.revision_session_id = rs.id WHERE rs.session_type = 'daily' AND rs.date < '2026-12-28' ORDER BY rs.date DESC, rh.sort_order DESC LIMIT 1`,
    ).get().hizb_number;
    assert.equal(lastBeforeMon, 6);
    assert.deepEqual(moraja.selectNextRevisionHizbs([1, 2, 3, 4, 5, 6], lastBeforeMon, 2), [1, 2]);
    rdb2.close();
  });

  // ── 6.13 Simple Recurring Daily Notification Tests ────────────────────────
  test('NOTIF-1', 'Schedules exactly one recurring notification per weekday (7 total) at 22:00 default', () => {
    const planned = notifications.planDailyRecurringReminders({
      enabled: true,
      reminderTime: '22:00',
    });
    assert.equal(planned.length, 7);
    const ids = new Set(planned.map((n) => n.id));
    assert.equal(ids.size, 7); // zero duplicates
    assert.deepEqual(
      planned.map((n) => n.expoWeekday),
      [1, 2, 3, 4, 5, 6, 7],
    );
    assert.deepEqual(
      planned.map((n) => n.jsWeekday),
      [0, 1, 2, 3, 4, 5, 6],
    );
    for (const note of planned) {
      assert.equal(note.hour, 22);
      assert.equal(note.minute, 0);
      assert.equal(note.title, 'MyQPT — لا تنسَ وردك اليومي');
      assert.ok(note.body.includes('لا تنسَ وردك اليومي من القرآن الكريم 🌿'));
      assert.ok(note.body.startsWith(note.dua));
    }
  });

  test('NOTIF-2', 'Rotates 7 distinct weekday duas while keeping the reminder sentence consistent', () => {
    const duas = [0, 1, 2, 3, 4, 5, 6].map((d) => notifications.getDuaForJsWeekday(d));
    assert.equal(new Set(duas).size, 7);
    assert.equal(notifications.getDuaForJsWeekday(7), duas[0]); // wraps Sunday
    const sunBody = notifications.buildDailyReminderBody(0);
    assert.ok(sunBody.includes('اللهم أعنّي على حفظ كتابك'));
    assert.ok(sunBody.endsWith('لا تنسَ وردك اليومي من القرآن الكريم 🌿'));
  });

  test('NOTIF-3', 'Custom reminder time updates all 7 weekday triggers accurately', () => {
    const planned = notifications.planDailyRecurringReminders({
      enabled: true,
      reminderTime: '21:15',
    });
    assert.equal(planned.length, 7);
    assert.ok(planned.every((n) => n.hour === 21 && n.minute === 15));
  });

  test('NOTIF-4', 'Disabled toggle or invalid time schedules zero notifications', () => {
    assert.deepEqual(
      notifications.planDailyRecurringReminders({ enabled: false, reminderTime: '22:00' }),
      [],
    );
    assert.deepEqual(
      notifications.planDailyRecurringReminders({ enabled: true, reminderTime: '25:99' }),
      [],
    );
  });

  test('NOTIF-5', 'Cancels both current and legacy task-based notification IDs without touching unrelated ones', () => {
    assert.equal(notifications.isMyQPTNotificationId('myqpt-daily-weekday-1'), true);
    assert.equal(notifications.isMyQPTNotificationId('myqpt-daily-weekday-7'), true);
    assert.equal(notifications.isMyQPTNotificationId('myqpt-reminder-1-2026-12-26'), true);
    assert.equal(notifications.isMyQPTNotificationId('myqpt-reminder-2-2026-12-26'), true);
    assert.equal(notifications.isMyQPTNotificationId('other-app-notification'), false);
  });

  console.log(`\nAll ${passed} tests passed!`);
} finally {
  rmSync(outDir, { recursive: true, force: true });
}
