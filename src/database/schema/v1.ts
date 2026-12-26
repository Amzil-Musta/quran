/**
 * Corrected v1 SQLite Schema (per approved Phase 1 architecture).
 * - portion_number strictly constrained to 1..3
 * - portions_per_thumn locked to 3
 * - daily_portions_target constrained to 1..3
 * - is_initial = 1 rows MUST have date = NULL (baseline without fake history)
 * - historical revision_sessions/revision_hizbs and wird_sessions/wird_hizbs persisted verbatim
 */
export const SCHEMA_V1_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS schema_migrations (
    version     INTEGER PRIMARY KEY,
    applied_at  TEXT NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS settings (
    id                           INTEGER PRIMARY KEY CHECK (id = 1),
    baseline_memorized_hizbs     INTEGER NOT NULL DEFAULT 6  CHECK (baseline_memorized_hizbs BETWEEN 0 AND 60),
    current_hizb                 INTEGER NOT NULL DEFAULT 7  CHECK (current_hizb BETWEEN 1 AND 60),
    current_thumn                INTEGER NOT NULL DEFAULT 1  CHECK (current_thumn BETWEEN 1 AND 8),
    current_portion              INTEGER NOT NULL DEFAULT 3  CHECK (current_portion BETWEEN 1 AND 3),
    weekly_thumn_target          INTEGER NOT NULL DEFAULT 2  CHECK (weekly_thumn_target BETWEEN 1 AND 14),
    portions_per_thumn           INTEGER NOT NULL DEFAULT 3  CHECK (portions_per_thumn = 3),
    daily_portions_target        INTEGER NOT NULL DEFAULT 1  CHECK (daily_portions_target BETWEEN 1 AND 3),
    comprehensive_revision_day   INTEGER NOT NULL DEFAULT 0  CHECK (comprehensive_revision_day BETWEEN 0 AND 6),
    revision_hizbs_per_day       INTEGER NOT NULL DEFAULT 2  CHECK (revision_hizbs_per_day BETWEEN 1 AND 6),
    wird_hizbs_per_day           INTEGER NOT NULL DEFAULT 2  CHECK (wird_hizbs_per_day BETWEEN 1 AND 6),
    language                     TEXT    NOT NULL DEFAULT 'ar',
    theme                        TEXT    NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
    created_at                   TEXT    NOT NULL,
    updated_at                   TEXT    NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS memorization_records (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    date            TEXT,
    hizb_number     INTEGER NOT NULL CHECK (hizb_number BETWEEN 1 AND 60),
    thumn_number    INTEGER NOT NULL CHECK (thumn_number BETWEEN 1 AND 8),
    portion_number  INTEGER NOT NULL CHECK (portion_number BETWEEN 1 AND 3),
    completed       INTEGER NOT NULL DEFAULT 1 CHECK (completed IN (0, 1)),
    is_initial      INTEGER NOT NULL DEFAULT 0 CHECK (is_initial IN (0, 1)),
    created_at      TEXT    NOT NULL,
    updated_at      TEXT    NOT NULL,
    CHECK ((is_initial = 1 AND date IS NULL) OR (is_initial = 0 AND date IS NOT NULL))
  );`,

  `CREATE UNIQUE INDEX IF NOT EXISTS ux_mem_date_portion
    ON memorization_records (date, hizb_number, thumn_number, portion_number)
    WHERE date IS NOT NULL;`,

  `CREATE UNIQUE INDEX IF NOT EXISTS ux_mem_initial_portion
    ON memorization_records (hizb_number, thumn_number, portion_number)
    WHERE is_initial = 1;`,

  `CREATE INDEX IF NOT EXISTS ix_mem_date ON memorization_records (date);`,
  `CREATE INDEX IF NOT EXISTS ix_mem_position ON memorization_records (hizb_number, thumn_number, portion_number);`,

  `CREATE TABLE IF NOT EXISTS revision_sessions (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    date          TEXT NOT NULL,
    session_type  TEXT NOT NULL CHECK (session_type IN ('daily', 'comprehensive')),
    completed     INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    UNIQUE (date, session_type)
  );`,

  `CREATE INDEX IF NOT EXISTS ix_rev_date ON revision_sessions (date);`,

  `CREATE TABLE IF NOT EXISTS revision_hizbs (
    id                   INTEGER PRIMARY KEY AUTOINCREMENT,
    revision_session_id  INTEGER NOT NULL REFERENCES revision_sessions(id) ON DELETE CASCADE,
    hizb_number          INTEGER NOT NULL CHECK (hizb_number BETWEEN 1 AND 60),
    sort_order           INTEGER NOT NULL DEFAULT 0,
    completed            INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    UNIQUE (revision_session_id, hizb_number)
  );`,

  `CREATE TABLE IF NOT EXISTS wird_sessions (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    date        TEXT NOT NULL UNIQUE,
    month_key   TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
  );`,

  `CREATE INDEX IF NOT EXISTS ix_wird_month ON wird_sessions (month_key);`,

  `CREATE TABLE IF NOT EXISTS wird_hizbs (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    wird_session_id  INTEGER NOT NULL REFERENCES wird_sessions(id) ON DELETE CASCADE,
    hizb_number      INTEGER NOT NULL CHECK (hizb_number BETWEEN 1 AND 60),
    sort_order       INTEGER NOT NULL DEFAULT 0,
    completed        INTEGER NOT NULL DEFAULT 0 CHECK (completed IN (0, 1)),
    UNIQUE (wird_session_id, hizb_number)
  );`,
];
