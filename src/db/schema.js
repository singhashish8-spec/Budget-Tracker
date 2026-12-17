// Versioned migrations, applied in order. Each migration's statements run once,
// tracked via the schema_meta table — mirrors the blueprint's "Schema Version
// Management" / "Automated Database Migrations" requirement so future columns
// (location, custom recurrence, etc.) can be added without touching past rows.

export const MIGRATIONS = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS schema_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        mono TEXT NOT NULL,
        color TEXT NOT NULL,
        is_builtin INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0
      );`,
      `CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        merchant TEXT NOT NULL,
        account TEXT,
        date TEXT NOT NULL,
        amount INTEGER NOT NULL,
        category_id TEXT REFERENCES categories(id),
        type TEXT NOT NULL CHECK(type IN ('expense','income')),
        source TEXT NOT NULL DEFAULT 'manual',
        created_at INTEGER NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at);`,
      `CREATE INDEX IF NOT EXISTS idx_transactions_category ON transactions(category_id);`,
      `CREATE TABLE IF NOT EXISTS budgets (
        category_id TEXT PRIMARY KEY REFERENCES categories(id),
        monthly_limit INTEGER NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT
      );`,
    ],
  },
  {
    version: 2,
    statements: [
      `CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        amount INTEGER NOT NULL,
        due_day INTEGER NOT NULL,
        paid_for TEXT,
        created_at INTEGER NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS goals (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        target_amount INTEGER NOT NULL,
        saved_amount INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS net_worth_items (
        id TEXT PRIMARY KEY,
        kind TEXT NOT NULL CHECK(kind IN ('asset','liability')),
        label TEXT NOT NULL,
        amount INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      );`,
      `CREATE TABLE IF NOT EXISTS pattern_prefs (
        signature TEXT PRIMARY KEY,
        status TEXT NOT NULL CHECK(status IN ('confirmed','dismissed'))
      );`,
      `CREATE TABLE IF NOT EXISTS sms_log (
        id TEXT PRIMARY KEY,
        raw_sms TEXT NOT NULL,
        txn_id TEXT REFERENCES transactions(id),
        created_at INTEGER NOT NULL
      );`,
    ],
  },
  {
    // Additive only (ADD COLUMN) — safe, and the migration safeguard would
    // block anything destructive here anyway.
    version: 3,
    statements: [
      // Free-text note the user attaches to a transaction.
      `ALTER TABLE transactions ADD COLUMN note TEXT;`,
      // Exact bank/UPI sender id captured from the SMS, for showing bank name.
      `ALTER TABLE transactions ADD COLUMN sms_address TEXT;`,
      // Full timestamp (ms) of the original SMS, for showing date & time.
      `ALTER TABLE transactions ADD COLUMN sms_date INTEGER;`,
      // SMS bodies the user chose to ignore forever, so they're never
      // re-imported. Keyed by a normalized signature of the message.
      `CREATE TABLE IF NOT EXISTS sms_ignores (
        signature TEXT PRIMARY KEY,
        created_at INTEGER NOT NULL
      );`,
    ],
  },
  {
    // Additive only, like v3.
    version: 4,
    statements: [
      // How the money moved: 'cash' | 'upi' | 'card' | 'bank'. Cash spending is
      // invisible to SMS tracking, so it can only ever be entered by hand.
      `ALTER TABLE transactions ADD COLUMN method TEXT;`,
      // When the transaction actually happened, as a timestamp. `date` is only
      // ever a display string ("16 Jun") and `sms_date` exists solely for
      // SMS-derived rows, so a hand-entered transaction had no real date to
      // sort or total by — it fell back to when it was typed in.
      `ALTER TABLE transactions ADD COLUMN occurred_at INTEGER;`,
    ],
  },
  {
    // Additive only.
    version: 5,
    statements: [
      // What stretch of time a budget covers: 'month' (calendar, the old and
      // still-default behaviour), 'cycle' (payday to payday, which is when the
      // money actually arrives), or 'custom' (a deadline the user picks).
      `ALTER TABLE budgets ADD COLUMN period TEXT;`,
      // Only used by 'custom' — the window it runs between.
      `ALTER TABLE budgets ADD COLUMN starts_at INTEGER;`,
      `ALTER TABLE budgets ADD COLUMN ends_at INTEGER;`,
    ],
  },
  {
    // Additive only.
    version: 6,
    statements: [
      // Optional deadline (ms timestamp) for a savings goal, so we can show how
      // much per month is needed to reach it in time and whether you're on pace.
      `ALTER TABLE goals ADD COLUMN target_date INTEGER;`,
    ],
  },
  {
    // Additive only.
    version: 7,
    statements: [
      // What kind of recurring bill this is: null/'bill' = a plain monthly bill,
      // 'emi' = a loan instalment, 'subscription' = a recurring service.
      `ALTER TABLE reminders ADD COLUMN kind TEXT;`,
      // Subscription billing frequency: 'monthly' | 'yearly'.
      `ALTER TABLE reminders ADD COLUMN cadence TEXT;`,
      // EMI: total number of instalments in the loan.
      `ALTER TABLE reminders ADD COLUMN term_count INTEGER;`,
      // EMI first-instalment month / yearly-subscription anchor (ms timestamp),
      // used to work out instalments left, payoff date, and next renewal.
      `ALTER TABLE reminders ADD COLUMN start_at INTEGER;`,
    ],
  },
  {
    // Additive only.
    version: 8,
    statements: [
      // Remembers "payments to this merchant always go in this category", so
      // future SMS transactions auto-file and stop being flagged for review.
      // signature = the normalized merchant name (lower-cased, trimmed).
      `CREATE TABLE IF NOT EXISTS merchant_rules (
        signature TEXT PRIMARY KEY,
        category_id TEXT NOT NULL
      );`,
    ],
  },
  {
    // Additive only.
    version: 9,
    statements: [
      // Warranty duration in months for high-value items, so the app can alert
      // before the warranty expires.
      `ALTER TABLE transactions ADD COLUMN warranty_months INTEGER;`,
    ],
  },
  {
    // A first-class warranty record. The transactions.warranty_months column is
    // a quick tag on a purchase; this table is for the full picture Indian
    // households actually need — brand, dealer, serial/invoice number, an
    // optional extended warranty, and a photo of the bill or warranty card —
    // and it can stand alone (a cash-bought mixer never logged as a txn) or link
    // to a transaction / EMI. Everything but product + dates is optional.
    version: 10,
    statements: [
      `CREATE TABLE IF NOT EXISTS warranties (
        id TEXT PRIMARY KEY,
        product TEXT NOT NULL,
        brand TEXT,
        amount INTEGER,
        purchase_at INTEGER NOT NULL,
        warranty_months INTEGER NOT NULL,
        extended_months INTEGER,
        store TEXT,
        serial TEXT,
        photo TEXT,
        txn_id TEXT,
        reminder_id TEXT,
        note TEXT,
        created_at INTEGER NOT NULL
      );`,
    ],
  },
  {
    // Warranties grow two children:
    //   • documents — a warranty is only as good as the paperwork behind it, and
    //     Indian bills arrive as photos AND as PDFs over email, so a product can
    //     hold several files (invoice, warranty card, serial plate).
    //   • claims — what actually happened to the product: a repair raised, a
    //     service visit, what it cost. Without this the warranty is just a date.
    // The single `photo` column is folded into the documents table so nothing
    // already saved is lost; the column stays behind for older bundles reading
    // the same database.
    version: 11,
    statements: [
      `CREATE TABLE IF NOT EXISTS warranty_documents (
        id TEXT PRIMARY KEY,
        warranty_id TEXT NOT NULL,
        name TEXT,
        mime TEXT,
        data TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_wdocs_warranty ON warranty_documents(warranty_id);`,
      `CREATE TABLE IF NOT EXISTS warranty_claims (
        id TEXT PRIMARY KEY,
        warranty_id TEXT NOT NULL,
        raised_at INTEGER NOT NULL,
        kind TEXT,
        issue TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        cost INTEGER,
        note TEXT,
        created_at INTEGER NOT NULL
      );`,
      `CREATE INDEX IF NOT EXISTS idx_wclaims_warranty ON warranty_claims(warranty_id);`,
      `INSERT INTO warranty_documents (id, warranty_id, name, mime, data, created_at)
         SELECT 'doc_' || id, id, 'Bill photo', 'image/jpeg', photo, created_at
         FROM warranties WHERE photo IS NOT NULL AND photo <> '';`,
    ],
  },
  {
    // Additive only.
    version: 12,
    statements: [
      // Side-hustle mode: which spending belongs to the business rather than the
      // household, so tax time is a filter instead of an archaeology project.
      // 1 = business, 0/null = personal.
      `ALTER TABLE transactions ADD COLUMN business INTEGER;`,
      // GST percentage on a business expense (18 = 18%), for the input-credit
      // total. Null means "not tracked", which is different from 0%.
      `ALTER TABLE transactions ADD COLUMN gst_rate INTEGER;`,
      // What kind of holding a net-worth line is — 'gold' | 'chit' | 'sip' |
      // 'fd' | 'property' | 'cash' | 'other'. Lets the list group itself the way
      // an Indian household actually thinks about savings.
      `ALTER TABLE net_worth_items ADD COLUMN category TEXT;`,
      // Gold is held in grams, not rupees: storing the weight means the value can
      // be refreshed by typing today's rate instead of recomputing by hand.
      `ALTER TABLE net_worth_items ADD COLUMN quantity REAL;`,
      `ALTER TABLE net_worth_items ADD COLUMN unit TEXT;`,
      // Zero-based budgeting ("give every rupee a job"). One row per category
      // per month holding what you ASSIGNED to it. What's been spent is derived
      // from transactions, and what's left rolls forward into the next month —
      // which is the whole point, and the thing the plain budgets table (one
      // fixed limit per category, reset every month) cannot express.
      `CREATE TABLE IF NOT EXISTS envelopes (
        id TEXT PRIMARY KEY,
        category_id TEXT NOT NULL,
        period_key TEXT NOT NULL,
        assigned INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
      );`,
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_envelope_period ON envelopes(category_id, period_key);`,
    ],
  },
  {
    // Additive only.
    version: 13,
    statements: [
      // Named temporary budgets for festivals/weddings/events: a date range +
      // an amount, optionally scoped to one category. Spend is computed live
      // from transactions whose occurred date falls in [starts_at, ends_at],
      // not stored — so editing the range or category re-scopes it for free.
      `CREATE TABLE IF NOT EXISTS event_budgets (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        starts_at INTEGER NOT NULL,
        ends_at INTEGER NOT NULL,
        budget_amount INTEGER NOT NULL,
        category_id TEXT REFERENCES categories(id),
        created_at INTEGER NOT NULL
      );`,
      // Remembered CSV column layout per bank, keyed by a user-given name
      // ("HDFC", "SBI credit card"...), so re-importing that bank's export
      // later skips the column-mapping step.
      `CREATE TABLE IF NOT EXISTS csv_bank_profiles (
        name TEXT PRIMARY KEY,
        mapping TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );`,
    ],
  },
  {
    version: 14,
    statements: [
      // Keep amount in rupees for old app versions. Never rescale it in place.
      `ALTER TABLE transactions ADD COLUMN amount_paise INTEGER;`,
      `UPDATE transactions SET amount_paise = amount * 100
       WHERE amount_paise IS NULL AND typeof(amount) = 'integer'
       AND amount BETWEEN 0 AND 90071992547409;`,
    ],
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

export const BUILTIN_CATEGORIES = [
  { id: 'food', label: 'Food & Dining', mono: 'FD', color: '#C2622E' },
  { id: 'groceries', label: 'Groceries', mono: 'GR', color: '#6B8F3C' },
  { id: 'transport', label: 'Transport', mono: 'TR', color: '#2D6E8F' },
  { id: 'rent', label: 'Rent & Housing', mono: 'RN', color: '#7A5C9E' },
  { id: 'utilities', label: 'Utilities', mono: 'UT', color: '#B8892B' },
  { id: 'shopping', label: 'Shopping', mono: 'SH', color: '#C24D6B' },
  { id: 'health', label: 'Health', mono: 'HE', color: '#1E8F72' },
  { id: 'entertainment', label: 'Entertainment', mono: 'EN', color: '#8F4D9E' },
  { id: 'emi', label: 'EMI & Loans', mono: 'EL', color: '#A13B3B' },
  { id: 'invest', label: 'Investments', mono: 'IN', color: '#0E6E4F' },
  { id: 'subscriptions', label: 'Subscriptions', mono: 'SU', color: '#5B6B8F' },
  { id: 'income', label: 'Income', mono: 'CR', color: '#2F8F4D' },
  { id: 'transfer', label: 'Transfers', mono: 'TF', color: '#6B7280' },
  { id: 'other', label: 'Others', mono: 'OT', color: '#8A8577' },
];

// Only an absent metadata table on a new database means version zero.
// A failed query must propagate instead of replaying old migrations.
export async function pendingMigrations(db) {
  const tables = await db.query("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('schema_meta','transactions')");
  const names = tables.values?.map(row => row.name) ?? [];
  if (!names.length) return MIGRATIONS;
  if (!names.includes('schema_meta')) throw new Error('Database version information is missing');
  const result = await db.query("SELECT value FROM schema_meta WHERE key = 'schema_version'");
  const version = String(result.values?.[0]?.value ?? '');
  if (!/^[1-9]\d*$/.test(version)) throw new Error('Database version information is invalid');
  if (Number(version) > LATEST_SCHEMA_VERSION) throw new Error('Update Budget Tracker to open this newer database');
  return MIGRATIONS.filter(m => m.version > Number(version));
}
