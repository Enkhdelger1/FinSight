/**
 * Creates a demo account with ~4 months of realistic multi-currency expenses and budgets.
 *   email: demo@finsight.app   password: demo1234
 * Re-running the script resets the demo account.
 */
import bcrypt from 'bcryptjs';
import { pool, tx } from './db.js';
import { migrate } from './migrate.js';
import { createDefaultCategories } from './services/defaultCategories.js';
import { getRates, rateBetween } from './services/currency.js';
import { checkBudgetAlerts, currentMonth } from './services/budgets.js';

const EMAIL = 'demo@finsight.app';
const BASE = 'USD';

// deterministic pseudo-random generator so the demo data is the same each run
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (xs) => xs[Math.floor(rand() * xs.length)];
const between = (a, b) => Math.round((a + rand() * (b - a)) * 100) / 100;

const TEMPLATES = {
  groceries: { every: 3, merchants: ['Fresh Mart', 'Nomin Supermarket', 'Emart', 'CU'], range: [15, 70], items: ['Milk', 'Bread', 'Eggs', 'Apples', 'Rice', 'Chicken', 'Yogurt'] },
  dining: { every: 2, merchants: ['Starbucks', 'Tom N Toms', 'Pizza Hut', 'Modern Nomads', 'KFC'], range: [5, 35] },
  transport: { every: 2, merchants: ['UBCab Taxi', 'Bus card top-up', 'Shell Station', 'Petrovis'], range: [3, 40] },
  shopping: { every: 9, merchants: ['Zara', 'Uniqlo', 'Amazon', 'State Department Store'], range: [20, 120] },
  utilities: { every: 30, merchants: ['Unitel', 'Univision Internet', 'Electricity bill'], range: [25, 60] },
  housing: { every: 30, merchants: ['Monthly rent'], range: [450, 450] },
  health: { every: 14, merchants: ['Monos Pharmacy', 'Fitness Gym', 'Dental clinic'], range: [8, 60] },
  entertainment: { every: 6, merchants: ['Urgoo Cinema', 'Steam', 'Netflix', 'Karaoke'], range: [8, 40] },
  education: { every: 20, merchants: ['Udemy', 'Bookstore', 'Coursera'], range: [12, 50] },
};
const CURRENCY_MIX = [['USD', 0.55], ['MNT', 0.35], ['EUR', 0.1]];
const pickCurrency = () => { let r = rand(); for (const [c, p] of CURRENCY_MIX) { if ((r -= p) <= 0) return c; } return 'USD'; };

async function run() {
  await migrate({ log: () => {} });
  const { rates } = await getRates();
  await tx(async (c) => {
    await c.query('DELETE FROM users WHERE email = $1', [EMAIL]);
    const { rows: [user] } = await c.query(
      `INSERT INTO users (email, password_hash, name, base_currency, language) VALUES ($1,$2,'Demo User',$3,'en') RETURNING id`,
      [EMAIL, await bcrypt.hash('demo1234', 10), BASE],
    );
    await createDefaultCategories(c, user.id);
    const { rows: cats } = await c.query('SELECT id, key FROM categories WHERE user_id = $1', [user.id]);
    const catId = Object.fromEntries(cats.map((x) => [x.key, x.id]));

    const today = new Date();
    const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 3, 1));
    let count = 0;
    for (let d = new Date(start); d <= today; d.setUTCDate(d.getUTCDate() + 1)) {
      const date = d.toISOString().slice(0, 10);
      const dayIndex = Math.round((d - start) / 86400000);
      const weekend = [0, 6].includes(d.getUTCDay());
      for (const [key, t] of Object.entries(TEMPLATES)) {
        const due = t.every >= 30 ? d.getUTCDate() === (key === 'housing' ? 1 : 5) : rand() < (1 / t.every) * (weekend && ['dining', 'entertainment', 'shopping'].includes(key) ? 1.8 : 1);
        if (!due) continue;
        const usd = between(...t.range);
        const currency = key === 'housing' || key === 'utilities' ? 'USD' : pickCurrency();
        const amount = currency === 'MNT' ? Math.round((usd * rateBetween(rates, 'USD', 'MNT')) / 100) * 100 : Math.round(usd * rateBetween(rates, 'USD', currency) * 100) / 100;
        const rate = rateBetween(rates, currency, BASE);
        const source = key === 'groceries' || (key === 'dining' && rand() < 0.4) ? 'receipt' : 'manual';
        const { rows: [e] } = await c.query(
          `INSERT INTO expenses (user_id, category_id, amount, currency, base_amount, base_currency, exchange_rate, merchant, expense_date, payment_method, source)
           VALUES ($1,$2,$3,$4,ROUND($3::numeric * $5::numeric, 2),$6,$5,$7,$8,$9,$10) RETURNING id`,
          [user.id, catId[key], amount, currency, rate, BASE, pick(t.merchants), date, pick(['card', 'card', 'cash', 'transfer']), source],
        );
        if (t.items) {
          const n = 2 + Math.floor(rand() * 3);
          let left = amount;
          for (let i = 0; i < n; i++) {
            const share = i === n - 1 ? left : Math.round((amount / n) * 100) / 100;
            left = Math.round((left - share) * 100) / 100;
            await c.query('INSERT INTO expense_items (expense_id, name, quantity, unit_price, total) VALUES ($1,$2,1,$3,$3)', [e.id, pick(t.items), share]);
          }
        }
        count++;
        void dayIndex;
      }
    }
    // one unusually large dining bill this month, to demonstrate anomaly detection
    const anomalyDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), Math.max(1, today.getUTCDate() - 1))).toISOString().slice(0, 10);
    await c.query(
      `INSERT INTO expenses (user_id, category_id, amount, currency, base_amount, base_currency, exchange_rate, merchant, description, expense_date)
       VALUES ($1,$2,145,'USD',145,'USD',1,'Hotel Restaurant','Team dinner',$3)`,
      [user.id, catId.dining, anomalyDate],
    );
    await c.query(
      `INSERT INTO budgets (user_id, category_id, amount, alert_threshold) VALUES
         ($1, NULL, 2800, 85), ($1, $2, 350, 80), ($1, $3, 400, 80), ($1, $4, 250, 80)`,
      [user.id, catId.groceries, catId.dining, catId.transport],
    );
    console.log(`Seeded demo user ${EMAIL} / demo1234 with ${count + 1} expenses`);
    seed = user.id;
  });
  const { rows: [{ id }] } = await pool.query('SELECT id FROM users WHERE email = $1', [EMAIL]);
  await checkBudgetAlerts(id, currentMonth());
}

run().then(() => pool.end()).catch((e) => { console.error(e); process.exit(1); });
