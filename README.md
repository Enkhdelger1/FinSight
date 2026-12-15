# FinSight — AI-Based Personal Finance Management System

A web application that automates expense tracking with **OCR receipt recognition**, normalises spending
across **multiple currencies**, supports a **multilingual interface (English / Mongolian)**, and turns
spending data into **budgets, alerts, charts and insights**.

Built as the practical part of the thesis *"AI-Based Personal Finance Management System with Receipt
Recognition, Multilingual Support, and Currency Conversion"*.

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite, React Router, react-i18next, Chart.js |
| Backend | Node.js 22, Express 5, Zod validation, JWT auth (bcrypt) |
| Database | PostgreSQL 16 |
| OCR | Tesseract (tesseract.js, LSTM engine) + sharp image pre-processing, English + Mongolian models |
| AI / analytics | Rule-based receipt parser, Naive Bayes category classifier, statistical insights (forecast, z-score anomalies) |
| Currency | open.er-api.com live rates, cached in the DB, with offline fallback |

## Features → proposal objectives

| Proposal objective / module | Where it lives |
|---|---|
| User Authentication Module | `server/src/routes/auth.js`, `client/src/auth.jsx` — register, login, JWT, password change |
| OCR Receipt Processing Module | `server/src/services/ocr.js` (pre-processing + Tesseract), `receiptParser.js` (merchant, date, currency, items, tax, total, confidence), `client/src/pages/ScanReceipt.jsx` |
| Expense Management Module | `server/src/routes/expenses.js` — CRUD, line items, search/filter/sort/paginate; `client/src/pages/Expenses.jsx` |
| Categorisation ("AI") | `server/src/services/categorizer.js` — multinomial Naive Bayes trained on a seed corpus + the user's own history (learns from corrections) |
| Financial Dashboard Module | `client/src/pages/Dashboard.jsx` — KPIs, cumulative-vs-budget pace chart, category breakdown, 12-month trend |
| Currency Conversion Module | `server/src/services/currency.js` — 18 currencies, every expense stored with original amount + rate + base amount; base currency switch re-normalises history; `client/src/pages/Currency.jsx` converter |
| Multilingual Support Module | `client/src/locales/{en,mn}.js` — full UI translation; insights/notifications are sent as structured data and translated on the client; OCR reads English and Mongolian (Cyrillic) receipts |
| Budget & Notification Module | `server/src/services/budgets.js` — monthly overall/category budgets, threshold alerts (deduplicated per month), notification bell |
| Analytics & Reporting Module | `server/src/routes/analytics.js`, `services/insights.js` — period summary & comparison, top merchants, month-end forecast, category trend changes, anomaly detection, weekend habit, CSV export, printable report |

## Quick start

Requirements: **Node.js ≥ 20** and **PostgreSQL ≥ 14** (or Docker).

```bash
# 1. start a database (or use your own PostgreSQL and edit server/.env)
docker compose up -d db

# 2. install everything
npm run setup
cp server/.env.example server/.env

# 3. create tables and a demo account with ~4 months of data
npm run db:seed

# 4. run API (http://localhost:4000) + web app (http://localhost:5173)
npm run dev
```

Log in with **demo@finsight.app / demo1234** (or press *Try the demo account*).

Sample receipt images for trying the scanner are in `samples/` (regenerate with `npm --prefix server run samples`).

### Windows without Docker
1. Install **Node.js LTS** from nodejs.org and **PostgreSQL** from postgresql.org/download/windows
   (remember the password you set for the `postgres` user; keep port 5432).
2. Open **SQL Shell (psql)** from the Start menu, press Enter at each prompt, type your password, then run the SQL below.
3. In PowerShell, inside the `finsight` folder, run each line separately:
   `npm run setup`, `Copy-Item server\.env.example server\.env`, `npm run db:seed`, `npm run dev`.
4. If PowerShell says *running scripts is disabled*, run once:
   `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

### Without Docker
Create the database yourself:
```sql
CREATE USER finance WITH PASSWORD 'finance' CREATEDB;
CREATE DATABASE finance OWNER finance;
```

### Production build
```bash
npm run build      # builds client/dist
NODE_ENV=production JWT_SECRET=<long-random-string> npm start   # API also serves the web app on :4000
```
or `docker compose --profile app up --build`.

## Tests

```bash
npm test
```
18 automated tests (Node's built-in test runner):
- **receipt parser** — amount formats (`1,234.56`, `1.234,56`, `12 500₮`), date formats (ISO, US, EU, Mongolian `2026 оны 03 сарын 14`), currency detection, English/Mongolian/EU receipts, quantities, fallbacks;
- **categoriser** — tokenisation, seed predictions in both languages, personalisation from history;
- **insights** — forecast, anomaly detection, insight generation;
- **API integration** — register → validation → expenses (multi-currency) → budgets → alerts → analytics → base-currency change, and a real **OCR** run on a sample receipt (needs PostgreSQL).

## Project structure

```
finsight/
├── server/                 Express API
│   ├── migrations/         SQL schema
│   ├── src/
│   │   ├── routes/         auth, users, categories, expenses, receipts, currency, budgets, notifications, analytics
│   │   ├── services/       ocr, receiptParser, categorizer, currency, budgets, insights, expenses, suggest
│   │   ├── middleware/     JWT auth, validation, error handling
│   │   ├── seed.js         demo data
│   │   └── index.js
│   └── test/
├── client/                 React app
│   └── src/
│       ├── pages/          Login, Register, Dashboard, Expenses, ScanReceipt, Budgets, Reports, Currency, Settings
│       ├── components/     Layout, ExpenseForm, charts, InsightList, Notifications, Modal, Icon
│       └── locales/        en.js, mn.js
├── samples/                sample receipt images
└── docs/ARCHITECTURE.md    architecture, data model, algorithms, API reference
```

See **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** for diagrams, the database schema, how the OCR
pipeline, parser, classifier and insights work, and the full API reference.

## Configuration (`server/.env`)

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `postgres://finance:finance@localhost:5432/finance` | PostgreSQL connection |
| `JWT_SECRET` | dev value | **Must** be set in production |
| `JWT_EXPIRES_IN` | `7d` | Token lifetime |
| `CLIENT_ORIGIN` | `http://localhost:5173` | CORS origin(s), comma-separated |
| `RATES_API_URL` | `https://open.er-api.com/v6/latest` | Exchange-rate provider (no key needed) |
| `RATES_TTL_HOURS` | `12` | Rate cache lifetime |
| `OCR_LANGS` | `eng+mon` | Tesseract languages (install more with `npm i @tesseract.js-data/<code>`) |

If your network needs an HTTP proxy, start Node with `NODE_USE_ENV_PROXY=1` so live exchange rates can be fetched.
Without network access the app keeps working on the last cached (or bundled) rates.

## Screenshots

| Receipt scanning | Reports |
|---|---|
| ![Scan](docs/screenshots/scan-result.png) | ![Reports](docs/screenshots/reports.png) |
| **Budgets** | **Dashboard (dark mode)** |
| ![Budgets](docs/screenshots/budgets.png) | ![Dashboard](docs/screenshots/dark.png) |
