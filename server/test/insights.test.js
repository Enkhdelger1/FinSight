import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecastMonth, findAnomalies, computeInsights } from '../src/services/insights.js';

test('forecastMonth projects linearly', () => {
  assert.equal(forecastMonth(300, 10, 30), 900);
});

test('findAnomalies flags outliers within a category', () => {
  const history = [20, 22, 18, 25, 21, 19, 23].map((v, i) => ({ id: i, category_id: 1, base_amount: v }));
  const recent = [{ id: 99, category_id: 1, base_amount: 120, merchant: 'X' }, { id: 100, category_id: 1, base_amount: 24 }];
  const a = findAnomalies(history, recent);
  assert.equal(a.length, 1);
  assert.equal(a[0].expense.id, 99);
});

test('computeInsights produces forecast, change and category insights', () => {
  const ins = computeInsights({
    thisMonth: [{ category_id: 1, key: 'dining', name: 'Dining', total: 300 }, { category_id: 2, key: 'groceries', name: 'Groceries', total: 200 }],
    lastMonthSamePeriod: [{ category_id: 1, total: 150 }, { category_id: 2, total: 210 }],
    dayOfMonth: 10, daysInMonth: 30, overallBudget: 1000, anomalies: [],
    dayTypeTotals: { weekend: 800, weekday: 400 },
  });
  const types = ins.map((i) => i.type);
  assert.ok(types.includes('forecast'));
  assert.equal(ins.find((i) => i.type === 'forecast').data.overBudget, true);
  assert.equal(ins.find((i) => i.type === 'top_category').data.categoryKey, 'dining');
  assert.equal(ins.find((i) => i.type === 'category_increase').data.change, 100);
  assert.ok(types.includes('month_change'));
  assert.ok(types.includes('weekend_spender'));
});
