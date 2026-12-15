/**
 * Receipt text parser.
 *
 * Turns raw OCR text into structured data:
 *   { merchant, date, currency, total, subtotal, tax, items[], confidence, warnings[] }
 *
 * The parser is rule-based and language-aware (English + Mongolian keywords). It is deliberately
 * tolerant of OCR noise: amounts may use "," or "." as decimal separators, spaces or dots as
 * thousands separators (e.g. "12 500₮", "1.234,56 €"), and the total is located by keyword
 * priority with a fallback to the largest plausible amount.
 */

const L = '\\p{L}'; // any letter (Latin or Cyrillic)
const kw = (words) => new RegExp(`(?<![${L}])(?:${words})(?![${L}])`, 'iu');

const KW = {
  grandTotal: kw('grand\\s*total|total\\s*due|amount\\s*due|balance\\s*due|total\\s*amount|to\\s*pay|нийт\\s*дүн|төлөх\\s*дүн|нийт\\s*төлөх'),
  total: kw('total|sum|нийт|бүгд|дүн|итого|сумма'),
  subtotal: kw('sub\\s*-?\\s*total|subtotal|net\\s*amount|дэд\\s*дүн|татваргүй\\s*дүн'),
  tax: kw('tax|vat|gst|hst|нөат|нхат|ндш|татвар'),
  // lines that carry amounts but are not purchased items
  nonItem: kw('total|subtotal|sub\\s*total|tax|vat|gst|cash|change|card|visa|mastercard|amex|debit|credit|tender(?:ed)?|paid|payment|balance|discount|savings|rounding|tip|нийт|дүн|бүгд|бэлэн|хариулт|карт|төлсөн|хөнгөлөлт|нөат|татвар'),
  tendered: kw('cash|change|tender(?:ed)?|paid|бэлэн|хариулт|төлсөн'),
  header: kw('receipt|invoice|welcome|thank|tel|phone|fax|www|http|address|cashier|кассчин|утас|баримт|тавтай|баярлалаа|ддтд|ттд|регистр'),
};

// currency symbols / codes -> ISO 4217
const CURRENCY_SYMBOLS = [
  [/₮|төг(?:рөг)?(?![\p{L}])|(?<![\p{L}])tg(?![\p{L}])/iu, 'MNT'],
  [/€/u, 'EUR'],
  [/£/u, 'GBP'],
  [/₩/u, 'KRW'],
  [/₽|руб/iu, 'RUB'],
  [/元|rmb/iu, 'CNY'],
  [/¥|円/u, 'JPY'],
  [/₹/u, 'INR'],
  [/₺/u, 'TRY'],
  [/\$/u, 'USD'],
];
const CURRENCY_CODES = ['USD', 'EUR', 'MNT', 'GBP', 'JPY', 'CNY', 'KRW', 'RUB', 'AUD', 'CAD', 'CHF', 'SGD', 'HKD', 'INR', 'TRY', 'KZT'];

// amount token: grouped thousands ("1,234.56", "12 500", "1.234,56") or plain ("12.50", "1250")
const AMOUNT_SRC = '\\d{1,3}(?:[ ,.\\u00a0\\u202f\']\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
const AMOUNT_RE = new RegExp(AMOUNT_SRC, 'g');
const QTY_RE = new RegExp(`(\\d+(?:[.,]\\d+)?)\\s*(?:x|×|\\*|@)\\s*(${AMOUNT_SRC})`, 'iu');
const QTY_REV_RE = new RegExp(`(${AMOUNT_SRC})\\s*(?:x|×|\\*)\\s*(\\d+(?:[.,]\\d+)?)(?![\\d.,])`, 'iu');

/** Parse a single amount string into a number, inferring decimal vs thousands separators. */
export function parseAmount(raw) {
  if (raw == null) return null;
  let s = String(raw).replace(/[^\d.,\s  '-]/g, '').trim();
  const negative = s.startsWith('-');
  s = s.replace(/-/g, '').replace(/[\s  ']/g, '');
  if (!s || !/\d/.test(s)) return null;
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  if (lastDot !== -1 && lastComma !== -1) {
    // both present: the right-most one is the decimal separator
    const dec = lastDot > lastComma ? '.' : ',';
    const thou = dec === '.' ? ',' : '.';
    s = s.split(thou).join('').replace(dec, '.');
  } else if (lastComma !== -1 || lastDot !== -1) {
    const sep = lastComma !== -1 ? ',' : '.';
    const parts = s.split(sep);
    const tail = parts[parts.length - 1];
    if (parts.length > 2 || tail.length === 3) s = parts.join(''); // thousands separator(s)
    else s = parts.join('.'); // decimal separator
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round((negative ? -n : n) * 100) / 100;
}

/** Find the last amount on a line, along with the text before it. */
function trailingAmount(line) {
  const matches = [...line.matchAll(AMOUNT_RE)];
  if (!matches.length) return null;
  const m = matches[matches.length - 1];
  const after = line.slice(m.index + m[0].length).trim();
  // allow trailing currency marks / tax codes such as "A", "T", "₮", "EUR"
  // ("%" and "F" are common OCR misreads of "₮")
  if (after && !/^[-\p{Sc}A-Za-zа-яА-ЯөүӨҮ.*%]{0,4}$/u.test(after)) return null;
  // reject things that look like dates/times/phone numbers
  if (/\d{1,2}[:/]\d{2}/.test(line.slice(Math.max(0, m.index - 3), m.index + m[0].length + 1)) && !/[.,]\d{2}$/.test(m[0])) return null;
  const value = parseAmount(m[0]);
  if (value == null) return null;
  const before = line.slice(0, m.index).replace(/[\p{Sc}]\s*$/u, '').trim();
  const negative = /-\s*$/.test(line.slice(0, m.index)) || after.startsWith('-');
  return { value: negative ? -value : value, raw: m[0], before, index: m.index };
}

const pad = (n) => String(n).padStart(2, '0');

function validDate(y, m, d) {
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCMonth() !== m - 1) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

/** Extract the first plausible date (ISO yyyy-mm-dd) from text. */
export function parseDate(text) {
  // 2026-03-14, 2026.03.14, 2026/03/14
  let m = text.match(/(?<!\d)(20\d{2})[-./](\d{1,2})[-./](\d{1,2})(?!\d)/);
  if (m) { const d = validDate(+m[1], +m[2], +m[3]); if (d) return d; }
  // Mongolian: 2026 оны 03 сарын 14
  m = text.match(/(20\d{2})\s*оны\s*(\d{1,2})\s*(?:сарын|сар)\s*(\d{1,2})/iu);
  if (m) { const d = validDate(+m[1], +m[2], +m[3]); if (d) return d; }
  // 14 Mar 2026 / Mar 14, 2026
  m = text.match(/(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?,?\s+(\d{2,4})/i);
  if (m) { const d = validDate(+m[3], MONTHS[m[2].toLowerCase()], +m[1]); if (d) return d; }
  m = text.match(/(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})/i);
  if (m) { const d = validDate(+m[3], MONTHS[m[1].toLowerCase()], +m[2]); if (d) return d; }
  // dd/mm/yyyy or mm/dd/yyyy (dd.mm.yy etc.)
  m = text.match(/(?<!\d)(\d{1,2})[-./](\d{1,2})[-./](\d{2,4})(?!\d)/);
  if (m) {
    const a = +m[1], b = +m[2], y = +m[3];
    // US style when the first part can't be a day-of-month < 13 ambiguity: prefer dd/mm unless impossible
    const dmy = validDate(y, b, a);
    const mdy = validDate(y, a, b);
    if (a > 12) return dmy;
    if (b > 12) return mdy;
    return text.includes('$') ? mdy || dmy : dmy || mdy;
  }
  return null;
}

/** Detect the receipt currency from symbols or ISO codes. */
export function detectCurrency(text) {
  const codeMatch = text.toUpperCase().match(new RegExp(`(?<![A-Z])(${CURRENCY_CODES.join('|')})(?![A-Z])`));
  if (codeMatch) return codeMatch[1];
  for (const [re, code] of CURRENCY_SYMBOLS) if (re.test(text)) return code;
  return null;
}

function cleanName(s) {
  return s
    .replace(/^[\s\-*#.:]+|[\s\-*#.:@x×]+$/giu, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function guessMerchant(lines) {
  for (const line of lines.slice(0, 6)) {
    const letters = (line.match(/\p{L}/gu) || []).length;
    if (letters < 3) continue;
    if (KW.header.test(line) && letters < 12) continue;
    if (/\d{3,}[-\s]?\d{3,}/.test(line)) continue; // phone / register numbers
    if (parseDate(line)) continue;
    if (trailingAmount(line) && KW.nonItem.test(line)) continue;
    return cleanName(line.replace(/[|_=~]+/g, ' ')).slice(0, 160);
  }
  return null;
}

/**
 * Parse OCR text of a receipt.
 * @param {string} text raw OCR output
 */
export function parseReceipt(text) {
  const warnings = [];
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\t/g, ' ').replace(/\s{2,}/g, '  ').trim())
    .filter((l) => l.length > 0);

  const merchant = guessMerchant(lines);
  const date = parseDate(lines.join('\n'));
  let currency = detectCurrency(lines.join('\n'));
  let currencyGuessed = false;
  if (!currency) {
    // no symbol found: a mostly-Cyrillic Mongolian receipt is almost certainly in tögrög
    const all = lines.join(' ');
    const cyr = (all.match(/[\u0400-\u04ff]/g) || []).length;
    const lat = (all.match(/[A-Za-z]/g) || []).length;
    if (cyr > 10 && cyr > lat * 2) { currency = 'MNT'; currencyGuessed = true; }
  }

  let subtotal = null;
  let tax = null;
  const totalCandidates = []; // { value, priority, lineIndex }
  const allAmounts = [];
  const items = [];
  let firstTotalLine = lines.length;
  let pendingName = null; // item name printed on its own line, price on the next

  lines.forEach((line, idx) => {
    const amt = parseDate(line) ? null : trailingAmount(line);
    if (amt) allAmounts.push({ value: amt.value, line: idx, tendered: KW.tendered.test(line) });

    if (KW.subtotal.test(line)) {
      if (amt) subtotal = amt.value;
      firstTotalLine = Math.min(firstTotalLine, idx);
      pendingName = null;
      return;
    }
    if (KW.tax.test(line) && !KW.grandTotal.test(line)) {
      if (amt && amt.value >= 0) tax = (tax || 0) + amt.value;
      pendingName = null;
      return;
    }
    if (KW.grandTotal.test(line) || KW.total.test(line)) {
      firstTotalLine = Math.min(firstTotalLine, idx);
      let value = amt?.value;
      // "TOTAL" on one line and the amount on the next
      if (value == null && lines[idx + 1]) {
        const next = trailingAmount(lines[idx + 1]);
        const label = next?.before.replace(new RegExp(`(?<![A-Z])(?:${CURRENCY_CODES.join('|')})(?![A-Z])`, 'i'), '');
        if (next && !/\p{L}{3,}/u.test(label)) value = next.value;
      }
      if (value != null && value > 0) {
        totalCandidates.push({ value, priority: KW.grandTotal.test(line) ? 2 : 1, lineIndex: idx });
      }
      pendingName = null;
      return;
    }
    if (idx >= firstTotalLine) return; // items appear before the totals block
    if (KW.nonItem.test(line) || KW.header.test(line)) { pendingName = null; return; }

    if (!amt) {
      const letters = (line.match(/\p{L}/gu) || []).length;
      pendingName = letters >= 2 && !parseDate(line) ? cleanName(line) : null;
      return;
    }

    let name = amt.before;
    let quantity = 1;
    let unitPrice = null;
    const q = name.match(QTY_RE) || line.match(QTY_RE);
    const qr = !q && name.match(QTY_REV_RE);
    if (q) {
      quantity = parseAmount(q[1].replace(',', '.')) || 1;
      unitPrice = parseAmount(q[2]);
      name = name.replace(q[0], ' ');
    } else if (qr) {
      unitPrice = parseAmount(qr[1]);
      quantity = parseAmount(qr[2].replace(',', '.')) || 1;
      name = name.replace(qr[0], ' ');
    } else {
      // leading quantity "2 Milk 1L   7.00" or trailing "Latte x2   9.00"
      const lead = name.match(/^(\d{1,2})\s+(?=\p{L})/u);
      const trail = name.match(/\s(?:x|×)\s*(\d{1,3})$/iu);
      if (lead) { quantity = Number(lead[1]); name = name.slice(lead[0].length); }
      else if (trail) { quantity = Number(trail[1]); name = name.slice(0, trail.index); }
    }
    // drop stray standalone numbers, but keep sizes such as "1л" or "12pk"
    name = cleanName(name.replace(new RegExp(`(?<![\\p{L}\\d])(?:${AMOUNT_SRC})(?![\\p{L}\\d])`, 'gu'), ' '));
    const hasLetters = /\p{L}{2,}/u.test(name);
    if (!hasLetters && pendingName) name = pendingName;
    pendingName = null;
    if (!/\p{L}{2,}/u.test(name)) return; // a bare number line — not an item
    if (amt.value <= 0 && !/disc|хөнг/i.test(name)) return;
    if (unitPrice == null && quantity > 1) unitPrice = Math.round((amt.value / quantity) * 100) / 100;
    items.push({
      name: name.slice(0, 200),
      quantity,
      unitPrice: unitPrice ?? amt.value,
      total: amt.value,
    });
  });

  // choose the total: highest keyword priority, then the largest amount among those lines
  let total = null;
  if (totalCandidates.length) {
    const best = Math.max(...totalCandidates.map((c) => c.priority));
    total = Math.max(...totalCandidates.filter((c) => c.priority === best).map((c) => c.value));
  }
  const itemsSum = Math.round(items.reduce((s, i) => s + i.total, 0) * 100) / 100;
  if (total == null) {
    if (subtotal != null) total = Math.round((subtotal + (tax || 0)) * 100) / 100;
    else {
      const plausible = allAmounts.filter((a) => !a.tendered && a.value > 0).map((a) => a.value);
      if (plausible.length) {
        total = Math.max(...plausible);
        warnings.push('total_not_labelled');
      } else if (itemsSum > 0) total = itemsSum;
    }
  }

  // --- confidence score (0..1): how much of the receipt could be understood and does it add up?
  let confidence = 0;
  if (total != null) confidence += 0.35;
  if (totalCandidates.length) confidence += 0.15;
  if (merchant) confidence += 0.15;
  if (date) confidence += 0.15;
  if (items.length) confidence += 0.1;
  const reference = subtotal ?? total;
  if (items.length && reference) {
    const diff = Math.abs(itemsSum - reference) / reference;
    const diffTax = tax ? Math.abs(itemsSum + tax - (total ?? 0)) / (total || 1) : 1;
    if (Math.min(diff, diffTax) < 0.02) confidence += 0.1;
    else warnings.push('items_do_not_match_total');
  }
  if (!date) warnings.push('date_not_found');
  if (!currency) warnings.push('currency_not_found');
  if (currencyGuessed) warnings.push('currency_guessed');
  if (total == null) warnings.push('total_not_found');

  return {
    merchant,
    date,
    currency,
    total,
    subtotal,
    tax: tax != null ? Math.round(tax * 100) / 100 : null,
    items,
    itemsSum,
    confidence: Math.round(Math.min(confidence, 1) * 100) / 100,
    warnings,
  };
}
