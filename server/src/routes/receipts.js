import { Router } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { z } from 'zod';
import { query } from '../db.js';
import config from '../config.js';
import { ah, validate, HttpError } from '../middleware/errors.js';
import { recognize } from '../services/ocr.js';
import { parseReceipt } from '../services/receiptParser.js';
import { suggestForUser } from '../services/suggest.js';

const router = Router();
fs.mkdirSync(config.uploadDir, { recursive: true });

const ALLOWED = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/heic': '.heic', 'image/heif': '.heif', 'image/bmp': '.bmp', 'image/tiff': '.tif' };

const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploadDir,
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ALLOWED[file.mimetype]}`),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => (ALLOWED[file.mimetype] ? cb(null, true) : cb(new HttpError(400, 'Unsupported image type'))),
});

async function analyse(userId, text) {
  const parsed = parseReceipt(text);
  const suggestion = await suggestForUser(userId, { merchant: parsed.merchant || '', items: parsed.items });
  return { parsed, suggestion };
}

/** Upload a receipt photo -> OCR -> parse -> category suggestion. Returns a draft expense. */
router.post('/', upload.single('image'), ah(async (req, res) => {
  if (!req.file) throw new HttpError(400, 'No image uploaded (field name: image)');
  let ocr;
  try {
    ocr = await recognize(req.file.path);
  } catch (err) {
    console.error('[ocr]', err);
    await query(
      `INSERT INTO receipts (user_id, file_path, original_name, mime_type, status) VALUES ($1,$2,$3,$4,'failed')`,
      [req.userId, req.file.filename, req.file.originalname, req.file.mimetype],
    );
    throw new HttpError(422, 'Could not read text from this image');
  }
  const { parsed, suggestion } = await analyse(req.userId, ocr.text);
  const { rows } = await query(
    `INSERT INTO receipts (user_id, file_path, original_name, mime_type, raw_text, parsed, ocr_confidence, processing_ms)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, created_at`,
    [req.userId, req.file.filename, req.file.originalname, req.file.mimetype, ocr.text, parsed, ocr.confidence, ocr.ms],
  );
  res.status(201).json({
    receiptId: rows[0].id, rawText: ocr.text, ocrConfidence: ocr.confidence, processingMs: ocr.ms, parsed, suggestion,
  });
}));

/** Parse receipt text that was typed / pasted (or re-parse edited OCR text). */
router.post('/parse-text', validate(z.object({ text: z.string().min(1).max(20000) })), ah(async (req, res) => {
  res.json(await analyse(req.userId, req.body.text));
}));

/** Category suggestion for a manual expense. */
router.post('/suggest-category', validate(z.object({
  merchant: z.string().max(200).default(''),
  description: z.string().max(2000).default(''),
})), ah(async (req, res) => {
  res.json(await suggestForUser(req.userId, req.body));
}));

router.get('/', ah(async (req, res) => {
  const { rows } = await query(
    `SELECT r.id, r.original_name, r.ocr_confidence, r.processing_ms, r.status, r.created_at,
            r.parsed->>'merchant' AS merchant, (r.parsed->>'total')::numeric AS total, r.parsed->>'currency' AS currency,
            (SELECT e.id FROM expenses e WHERE e.receipt_id = r.id LIMIT 1) AS expense_id
       FROM receipts r WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT 100`,
    [req.userId],
  );
  res.json(rows);
}));

router.get('/:id/image', ah(async (req, res) => {
  const { rows } = await query('SELECT file_path, mime_type FROM receipts WHERE id = $1 AND user_id = $2', [req.params.id, req.userId]);
  if (!rows[0]) throw new HttpError(404, 'Receipt not found');
  const file = path.join(config.uploadDir, path.basename(rows[0].file_path));
  if (!fs.existsSync(file)) throw new HttpError(404, 'Image file missing');
  res.type(rows[0].mime_type || 'image/jpeg').sendFile(file);
}));

export default router;
