import { fileURLToPath } from 'node:url';
// Generates sample receipt images (PNG) for testing OCR: npm run samples (from server/)
import sharp from 'sharp';
const out = fileURLToPath(new URL('../../samples/', import.meta.url));

function receiptSvg(lines, width = 520) {
  const lh = 30;
  const height = lines.length * lh + 60;
  const text = lines.map((l, i) => {
    const [left, right = ''] = Array.isArray(l) ? l : [l];
    const y = 45 + i * lh;
    const center = !Array.isArray(l);
    return center
      ? `<text x="${width / 2}" y="${y}" text-anchor="middle">${left}</text>`
      : `<text x="30" y="${y}">${left}</text><text x="${width - 30}" y="${y}" text-anchor="end">${right}</text>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="#fbfaf6"/>
    <g font-family="DejaVu Sans Mono, monospace" font-size="21" fill="#222">${text}</g></svg>`;
}

const english = [
  'FRESH MART', '123 Main Street', 'Date: 03/14/2026 10:42', ' ',
  ['Milk 1L', '2.49'], ['Whole Wheat Bread', '3.10'], ['Bananas 2 x 1.50', '3.00'], ['Eggs 12pk', '4.20'], ' ',
  ['SUBTOTAL', '12.79'], ['TAX', '1.02'], ['TOTAL', '$13.81'], ['CASH', '20.00'], ['CHANGE', '6.19'], ' ', 'THANK YOU!',
];
const mongolian = [
  'НОМИН СУПЕРМАРКЕТ', 'Огноо: 2026.05.02 18:20', ' ',
  ['Сүү 1л', '3 500'], ['Талх', '2 800'], ['Өндөг 10ш', '6 900'], ' ',
  ['НӨАТ', '1 200'], ['Нийт дүн', '13 200₮'], ['Бэлэн', '20 000'], ' ', 'Баярлалаа!',
];
const cafe = [
  'BLUE BEAN CAFE', '14 Mar 2026', ' ',
  ['Cappuccino', '4.50'], ['Croissant', '3.20'], ['Latte x2', '9.00'], ' ',
  ['TOTAL EUR', '16.70'], ['VISA', '16.70'],
];
for (const [name, lines] of [['receipt-grocery-en', english], ['receipt-grocery-mn', mongolian], ['receipt-cafe-eur', cafe]]) {
  await sharp(Buffer.from(receiptSvg(lines))).png().toFile(`${out}${name}.png`);
  console.log(`wrote samples/${name}.png`);
}
