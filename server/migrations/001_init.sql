-- FinSight: initial schema

CREATE TABLE IF NOT EXISTS users (
  id              SERIAL PRIMARY KEY,
  email           VARCHAR(255) NOT NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  name            VARCHAR(120) NOT NULL,
  base_currency   CHAR(3)      NOT NULL DEFAULT 'USD',
  language        VARCHAR(5)   NOT NULL DEFAULT 'en',
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS categories (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key         VARCHAR(40),              -- stable key for built-in categories (translated in UI)
  name        VARCHAR(80) NOT NULL,     -- display name for custom categories
  icon        VARCHAR(16) NOT NULL DEFAULT '📦',
  color       VARCHAR(9)  NOT NULL DEFAULT '#64748b',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);

CREATE TABLE IF NOT EXISTS receipts (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_path       VARCHAR(255) NOT NULL,
  original_name   VARCHAR(255),
  mime_type       VARCHAR(80),
  raw_text        TEXT,
  parsed          JSONB,
  ocr_confidence  NUMERIC(5,2),
  processing_ms   INTEGER,
  status          VARCHAR(20) NOT NULL DEFAULT 'processed', -- processed | failed | saved
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS expenses (
  id              SERIAL PRIMARY KEY,
  user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id     INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  receipt_id      INTEGER REFERENCES receipts(id) ON DELETE SET NULL,
  amount          NUMERIC(16,2) NOT NULL CHECK (amount >= 0),
  currency        CHAR(3)       NOT NULL,
  base_amount     NUMERIC(16,2) NOT NULL,     -- amount normalised into the user's base currency
  base_currency   CHAR(3)       NOT NULL,
  exchange_rate   NUMERIC(20,10) NOT NULL DEFAULT 1,
  merchant        VARCHAR(160),
  description     TEXT,
  expense_date    DATE          NOT NULL,
  payment_method  VARCHAR(20)   NOT NULL DEFAULT 'card', -- cash | card | transfer | other
  source          VARCHAR(10)   NOT NULL DEFAULT 'manual', -- manual | receipt
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ   NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_expenses_user_date ON expenses(user_id, expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_expenses_user_cat  ON expenses(user_id, category_id);

CREATE TABLE IF NOT EXISTS expense_items (
  id          SERIAL PRIMARY KEY,
  expense_id  INTEGER NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
  name        VARCHAR(200) NOT NULL,
  quantity    NUMERIC(10,3) NOT NULL DEFAULT 1,
  unit_price  NUMERIC(16,2),
  total       NUMERIC(16,2) NOT NULL
);

CREATE TABLE IF NOT EXISTS budgets (
  id               SERIAL PRIMARY KEY,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category_id      INTEGER REFERENCES categories(id) ON DELETE CASCADE, -- NULL = overall monthly budget
  amount           NUMERIC(16,2) NOT NULL CHECK (amount > 0),           -- in the user's base currency
  alert_threshold  INTEGER NOT NULL DEFAULT 80 CHECK (alert_threshold BETWEEN 1 AND 100),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- one budget per category, and one overall budget, per user
CREATE UNIQUE INDEX IF NOT EXISTS uq_budget_user_cat ON budgets(user_id, COALESCE(category_id, 0));

CREATE TABLE IF NOT EXISTS notifications (
  id          SERIAL PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type        VARCHAR(30) NOT NULL,       -- budget_warning | budget_exceeded | insight
  dedupe_key  VARCHAR(120),
  data        JSONB NOT NULL DEFAULT '{}',
  is_read     BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, dedupe_key)
);

CREATE TABLE IF NOT EXISTS exchange_rates (
  base        CHAR(3) PRIMARY KEY,
  rates       JSONB NOT NULL,
  provider    VARCHAR(60) NOT NULL,
  fetched_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  name        VARCHAR(120) PRIMARY KEY,
  applied_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
