import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReceipt, parseAmount, parseDate, detectCurrency } from '../src/services/receiptParser.js';

test('parseAmount handles common separator styles', () => {
  assert.equal(parseAmount('12.50'), 12.5);
  assert.equal(parseAmount('12,50'), 12.5);
  assert.equal(parseAmount('1,234.56'), 1234.56);
  assert.equal(parseAmount('1.234,56'), 1234.56);
  assert.equal(parseAmount('12 500'), 12500);
  assert.equal(parseAmount('12,500'), 12500);
  assert.equal(parseAmount('1.250.000'), 1250000);
  assert.equal(parseAmount('$7'), 7);
});

test('parseDate understands several formats', () => {
  assert.equal(parseDate('Date: 2026-03-14 12:31'), '2026-03-14');
  assert.equal(parseDate('2026.03.14'), '2026-03-14');
  assert.equal(parseDate('14/03/2026'), '2026-03-14');
  assert.equal(parseDate('$ 03/14/2026'), '2026-03-14');
  assert.equal(parseDate('14 Mar 2026'), '2026-03-14');
  assert.equal(parseDate('Mar 14, 2026'), '2026-03-14');
  assert.equal(parseDate('2026 оны 03 сарын 14'), '2026-03-14');
  assert.equal(parseDate('no date here'), null);
});

test('detectCurrency from symbols and codes', () => {
  assert.equal(detectCurrency('TOTAL $12.00'), 'USD');
  assert.equal(detectCurrency('Нийт 12,500₮'), 'MNT');
  assert.equal(detectCurrency('Summe 3,50 €'), 'EUR');
  assert.equal(detectCurrency('Amount EUR 3.50'), 'EUR');
  assert.equal(detectCurrency('total 12'), null);
});

test('parses a typical English supermarket receipt', () => {
  const r = parseReceipt(`
    FRESH MART
    123 Main Street
    Tel: 555-123-4567
    Date: 03/14/2026  10:42
    Milk 1L              2.49
    Bread Whole Wheat    3.10
    2 x 1.50 Bananas     3.00
    Eggs 12pk            4.20
    SUBTOTAL            12.79
    TAX 8%               1.02
    TOTAL               $13.81
    CASH                20.00
    CHANGE               6.19
    THANK YOU!`);
  assert.equal(r.merchant, 'FRESH MART');
  assert.equal(r.date, '2026-03-14');
  assert.equal(r.currency, 'USD');
  assert.equal(r.total, 13.81);
  assert.equal(r.subtotal, 12.79);
  assert.equal(r.tax, 1.02);
  assert.equal(r.items.length, 4);
  const bananas = r.items.find((i) => /banana/i.test(i.name));
  assert.equal(bananas.quantity, 2);
  assert.equal(bananas.unitPrice, 1.5);
  assert.equal(r.itemsSum, 12.79);
  assert.ok(r.confidence >= 0.9, `confidence ${r.confidence}`);
});

test('parses a Mongolian receipt with ₮ and space-grouped thousands', () => {
  const r = parseReceipt(`
    НОМИН СУПЕРМАРКЕТ
    ДДТД: 000123456789
    2026.05.02 18:20
    Сүү 1л            3 500
    Талх              2 800
    Өндөг 10ш        6 900
    НӨАТ              1 200
    Нийт дүн:       13 200₮
    Бэлэн           20 000
    Хариулт          6 800`);
  assert.equal(r.merchant, 'НОМИН СУПЕРМАРКЕТ');
  assert.equal(r.date, '2026-05-02');
  assert.equal(r.currency, 'MNT');
  assert.equal(r.total, 13200);
  assert.equal(r.items.length, 3);
  assert.equal(r.items[0].name, 'Сүү 1л');
});

test('falls back to the largest amount when no total keyword is present', () => {
  const r = parseReceipt(`Corner Cafe\nLatte 4.50\nMuffin 3.25\n7.75`);
  assert.equal(r.total, 7.75);
  assert.ok(r.warnings.includes('total_not_labelled'));
});

test('total on the line after the keyword, EU formatting', () => {
  const r = parseReceipt(`Bäckerei Schmidt\n14.03.2026\nBrot   3,20\nKaffee  2,80\nTOTAL\nEUR 6,00`);
  assert.equal(r.total, 6);
  assert.equal(r.currency, 'EUR');
  assert.equal(r.date, '2026-03-14');
  assert.equal(r.items.length, 2);
});

test('trailing "x2" quantity in the item name', () => {
  const r = parseReceipt('Blue Bean Cafe\nLatte x2   9.00\nTOTAL 9.00');
  assert.equal(r.items[0].name, 'Latte');
  assert.equal(r.items[0].quantity, 2);
  assert.equal(r.items[0].unitPrice, 4.5);
});

test('guesses MNT for Cyrillic receipts when the ₮ sign is misread', () => {
  const r = parseReceipt('НОМИН СУПЕРМАРКЕТ\nТалх   2 800\nНийт дүн   2 800%');
  assert.equal(r.total, 2800);
  assert.equal(r.currency, 'MNT');
  assert.ok(r.warnings.includes('currency_guessed'));
});
