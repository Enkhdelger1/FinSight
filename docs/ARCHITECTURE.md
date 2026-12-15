# FinSight — System Design

## 1. Architecture

Three-tier web application: a React single-page app talks to a stateless REST API over JSON; the API
owns all business logic and persists to PostgreSQL. OCR runs inside the API process in a Tesseract
WebAssembly worker, so no external OCR service (and no API key) is required.

```mermaid
flowchart LR
  subgraph Client["Browser — React SPA"]
    UI[Pages: Dashboard · Expenses · Scan · Budgets · Reports · Currency · Settings]
    I18N[i18next<br/>EN / MN]
    CH[Chart.js]
  end

  subgraph API["Node.js / Express API"]
    AUTH[Auth<br/>JWT + bcrypt]
    EXP[Expense service]
    REC[Receipt pipeline]
    CUR[Currency service]
    BUD[Budget & alerts]
    ANA[Analytics & insights]
    NB[Naive Bayes<br/>categoriser]
  end

  subgraph OCR["OCR"]
    SH[sharp<br/>pre-processing]
    TS[Tesseract LSTM<br/>eng + mon]
    PA[Receipt parser]
  end

  DB[(PostgreSQL)]
  FX[(Exchange-rate API<br/>open.er-api.com)]
  FS[(Uploads folder)]

  UI -- REST/JSON + Bearer token --> AUTH
  UI --> EXP & REC & CUR & BUD & ANA
  REC --> SH --> TS --> PA --> NB
  REC --> FS
  EXP --> CUR
  EXP --> BUD
  CUR -- cached 12 h --> FX
  AUTH & EXP & REC & CUR & BUD & ANA & NB --> DB
```

### Receipt-to-expense sequence

```mermaid
sequenceDiagram
  actor U as User
  participant W as Web app
  participant A as API
  participant O as OCR (sharp + Tesseract)
  participant P as Parser + Classifier
  participant D as PostgreSQL

  U->>W: choose / photograph receipt
  W->>A: POST /api/receipts (multipart image)
  A->>O: rotate, greyscale, upscale, normalise, sharpen → recognise
  O-->>A: raw text + OCR confidence
  A->>P: parseReceipt(text)
  P-->>A: merchant, date, currency, items, tax, total, confidence, warnings
  A->>D: load user's labelled history
  A->>P: Naive Bayes suggestCategory(merchant, items)
  A->>D: INSERT receipts (raw_text, parsed JSON)
  A-->>W: draft expense + suggestion + warnings
  U->>W: review / correct, Save
  W->>A: POST /api/expenses {…, receiptId, items}
  A->>A: convert amount → base currency
  A->>D: INSERT expense + items, mark receipt saved
  A->>D: check budgets → INSERT notifications (deduplicated)
  A-->>W: expense + new alerts
```

## 2. Data model

```mermaid
erDiagram
  USERS ||--o{ CATEGORIES : owns
  USERS ||--o{ EXPENSES : records
  USERS ||--o{ RECEIPTS : uploads
  USERS ||--o{ BUDGETS : sets
  USERS ||--o{ NOTIFICATIONS : receives
  CATEGORIES ||--o{ EXPENSES : classifies
  CATEGORIES ||--o| BUDGETS : limits
  RECEIPTS ||--o| EXPENSES : "source of"
  EXPENSES ||--o{ EXPENSE_ITEMS : contains

  USERS { int id PK; varchar email UK; varchar password_hash; varchar name; char base_currency; varchar language }
  CATEGORIES { int id PK; int user_id FK; varchar key "built-in key, translated in UI"; varchar name; varchar icon; varchar color }
  EXPENSES { int id PK; int user_id FK; int category_id FK; int receipt_id FK; numeric amount; char currency; numeric exchange_rate; numeric base_amount; char base_currency; varchar merchant; text description; date expense_date; varchar payment_method; varchar source "manual|receipt" }
  EXPENSE_ITEMS { int id PK; int expense_id FK; varchar name; numeric quantity; numeric unit_price; numeric total }
  RECEIPTS { int id PK; int user_id FK; varchar file_path; text raw_text; jsonb parsed; numeric ocr_confidence; int processing_ms; varchar status }
  BUDGETS { int id PK; int user_id FK; int category_id FK "NULL = overall"; numeric amount; int alert_threshold }
  NOTIFICATIONS { int id PK; int user_id FK; varchar type; varchar dedupe_key; jsonb data; bool is_read }
  EXCHANGE_RATES { char base PK; jsonb rates; varchar provider; timestamptz fetched_at }
```

Design decisions:
- **Each expense stores the original amount and currency, the rate used, and the base-currency amount.**
  History stays accurate even as rates move, analytics are simple `SUM(base_amount)` queries, and the
  original receipt amount is never lost. Changing the base currency re-normalises all rows in one transaction.
- **Notifications store a type and structured data, not text**, so the same alert renders in any UI language.
  A unique `(user_id, dedupe_key)` guarantees one alert per budget, month and level.
- **Built-in categories carry a stable `key`** that the UI translates; custom categories use their own name.

## 3. Algorithms

### 3.1 Image pre-processing (sharp)
EXIF auto-rotation → greyscale → upscale images narrower than 1400 px to 1800 px (Lanczos) → contrast
normalisation → sharpen. Tesseract runs with the LSTM engine and page-segmentation mode 6 (single
uniform block), which keeps item names and right-aligned prices on the same line.

### 3.2 Receipt parser (`receiptParser.js`)
1. **Amount normalisation** — infers decimal vs. thousands separators: when both `,` and `.` occur the
   right-most is decimal; a single separator followed by exactly 3 digits (or repeated) is thousands;
   spaces/apostrophes are thousands (`12 500₮`, `1'250.00`).
2. **Line classification** with English + Mongolian keyword sets: *grand total* (`grand total`, `amount due`,
   `нийт дүн`, …) > *total* (`total`, `нийт`, `дүн`, …), *subtotal*, *tax* (`tax`, `VAT`, `НӨАТ`), and
   non-item lines (`cash`, `change`, `card`, `бэлэн`, `хариулт`, …).
3. **Total selection** — highest-priority keyword line, largest amount among those; handles the amount on
   the following line. Fallbacks: subtotal + tax, then the largest non-tendered amount (with a warning).
4. **Items** — lines before the totals block ending in an amount; quantities from `2 x 1.50`, `1.50 x 2`,
   `Latte x2`, or a leading count; names on a separate line are joined with the following price line.
5. **Date** — ISO, `dd/mm/yyyy` vs `mm/dd/yyyy` disambiguation, `14 Mar 2026`, Mongolian `2026 оны 3 сарын 14`.
6. **Currency** — ISO codes, then symbols (`₮ € £ ₩ ₽ ¥ $`); a mostly-Cyrillic receipt with no symbol defaults to MNT.
7. **Confidence score** (0–1) — total found (+0.35), labelled total (+0.15), merchant (+0.15), date (+0.15),
   items (+0.1), items reconcile with subtotal/total within 2 % (+0.1). Warnings explain what is uncertain.

### 3.3 Category classifier (`categorizer.js`)
Multinomial **Naive Bayes** with Laplace smoothing, computed in log-space and soft-maxed into probabilities:

  P(c | w₁…wₙ) ∝ P(c) · Πᵢ (count(wᵢ, c) + 1) / (Σ_w count(w, c) + |V|)

Training data = a bilingual seed corpus (≈ 400 merchant/product words over 11 categories) **plus the
user's last 500 categorised expenses, weighted ×3**. Because the model is rebuilt from the user's
history on each request, every correction the user makes immediately improves later suggestions.
Merchant tokens are counted twice (they are the strongest signal). Below 20 % confidence the
suggestion falls back to *Other*.

### 3.4 Insights (`insights.js`)
| Insight | Method |
|---|---|
| Month-end forecast | linear projection: spent-to-date ÷ day-of-month × days-in-month, compared with the overall budget |
| Month-over-month change | month-to-date vs. the *same days* of the previous month |
| Category increase/decrease | same comparison per category; reported when ≥ 25 % and ≥ 5 % of total spending |
| Unusual expense | z-score of each expense this month against the category's previous 120 days (z ≥ 2.5, ≥ 5 samples, > 1.5 × mean) |
| Weekend habit | average daily spend on weekends vs. weekdays over 8 weeks (reported when ≥ 1.5×) |
| Budget status | spent ÷ limit vs. the user's alert threshold |

### 3.5 Currency conversion (`currency.js`)
USD-based rates are fetched from open.er-api.com, stored in `exchange_rates`, and reused for 12 hours.
Cross rates are computed as `rate(to) / rate(from)`. If the provider is unreachable, the last cached
rates are used (marked *stale* in the UI), and if none exist a bundled table of approximate rates.

## 4. Security
- Passwords hashed with bcrypt (cost 10); stateless JWT bearer tokens.
- Every query is scoped by `user_id`; foreign keys are checked for ownership before use.
- All input validated with Zod; parameterised SQL only.
- Upload limits: images only, 10 MB; random server-side filenames; images served only to their owner.
- Helmet security headers with a Content-Security-Policy; CSV export guards against formula injection.

## 5. API reference

All endpoints are under `/api`; all except `auth/register`, `auth/login` and `currency/*` need
`Authorization: Bearer <token>`.

| Method | Path | Description |
|---|---|---|
| POST | `/auth/register` | `{name, email, password, baseCurrency?, language?}` → `{token, user}` |
| POST | `/auth/login` | `{email, password}` → `{token, user}` |
| GET | `/auth/me` | current user |
| PATCH | `/users/me` | `{name?, language?, baseCurrency?}` (currency change re-normalises data) |
| POST | `/users/me/password` | `{currentPassword, newPassword}` |
| GET / POST | `/categories` | list (with expense counts) / create custom |
| PUT / DELETE | `/categories/:id` | update / delete custom (expenses move to *Other*) |
| GET | `/expenses` | `from, to, categoryId, q, source, sort, page, pageSize` → `{data, total, sum}` |
| GET | `/expenses/:id` | expense with items |
| POST | `/expenses` | `{amount, currency, expenseDate, categoryId?, merchant?, description?, paymentMethod?, receiptId?, items?}` → `{expense, alerts}` |
| PUT / DELETE | `/expenses/:id` | update (partial) / delete |
| POST | `/receipts` | multipart `image` → OCR + parse + category suggestion |
| POST | `/receipts/parse-text` | `{text}` → parse pasted/edited receipt text |
| POST | `/receipts/suggest-category` | `{merchant, description}` → `{categoryId, confidence}` |
| GET | `/receipts`, `/receipts/:id/image` | history / original image |
| GET | `/currency/currencies`, `/currency/rates?base=`, `/currency/convert?amount&from&to` | rates & conversion |
| GET / POST | `/budgets?month=YYYY-MM` | status for a month / create |
| PUT / DELETE | `/budgets/:id` | update / delete |
| GET | `/notifications` | latest 50 + unread count |
| POST | `/notifications/read-all`, `/notifications/:id/read` | mark read |
| GET | `/analytics/summary?from&to&compare=period\|month` | totals, change, by category, top merchants, by source |
| GET | `/analytics/trend?months=12` | monthly totals (overall and per category) |
| GET | `/analytics/daily?from&to` | daily totals |
| GET | `/analytics/insights` | insight list |
| GET | `/analytics/export.csv` | CSV export (same filters as `/expenses`) |

## 6. Possible extensions (future work)
- Mobile app (React Native) reusing the same API; on-device camera capture with edge detection/deskew.
- Cloud OCR (Google Vision) as an optional higher-accuracy engine behind the same `recognize()` interface.
- Recurring expenses and income tracking for full cash-flow and savings analysis.
- Gradient-boosted or transformer-based categoriser once enough labelled data has been collected.
