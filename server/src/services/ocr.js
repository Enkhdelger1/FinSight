import { fileURLToPath } from 'node:url';
/**
 * OCR service: image pre-processing (sharp) + text recognition (Tesseract via tesseract.js).
 *
 * Language models come from the @tesseract.js-data/* npm packages and are copied into a local
 * cache folder on first use, so the server needs no network access to run OCR.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import sharp from 'sharp';
import { createWorker } from 'tesseract.js';
import config from '../config.js';

const require = createRequire(import.meta.url);
const TESSDATA_DIR = fileURLToPath(new URL('../../.tessdata/', import.meta.url));

function prepareLanguageData(langs) {
  fs.mkdirSync(TESSDATA_DIR, { recursive: true });
  for (const lang of langs) {
    const target = path.join(TESSDATA_DIR, `${lang}.traineddata.gz`);
    if (fs.existsSync(target)) continue;
    let pkg;
    try {
      pkg = require(`@tesseract.js-data/${lang}`);
    } catch {
      throw new Error(`OCR language "${lang}" is not installed. Run: npm i @tesseract.js-data/${lang}`);
    }
    fs.copyFileSync(path.join(pkg.langPath, `${lang}.traineddata.gz`), target);
  }
}

let workerPromise = null;
let queue = Promise.resolve();

async function getWorker() {
  if (!workerPromise) {
    const langs = config.ocrLangs.split('+').filter(Boolean);
    prepareLanguageData(langs);
    workerPromise = createWorker(langs, 1 /* LSTM engine */, {
      langPath: TESSDATA_DIR,
      cachePath: TESSDATA_DIR,
      gzip: true,
    }).then(async (w) => {
      await w.setParameters({
        preserve_interword_spaces: '1',
        tessedit_pageseg_mode: '6', // one uniform block of text — keeps item names and prices on the same line
      });
      return w;
    }).catch((e) => { workerPromise = null; throw e; });
  }
  return workerPromise;
}

/**
 * Normalise a photo of a receipt for OCR: honour EXIF rotation, grey-scale, upscale small images,
 * stretch contrast and sharpen. Returns a PNG buffer.
 */
export async function preprocess(input) {
  const img = sharp(input, { failOn: 'none' }).rotate();
  const meta = await img.metadata();
  const width = meta.width || 0;
  let pipeline = img.grayscale();
  if (width && width < 1400) pipeline = pipeline.resize({ width: 1800, kernel: 'lanczos3' });
  else if (width > 3000) pipeline = pipeline.resize({ width: 2600 });
  return pipeline.normalize().sharpen().png().toBuffer();
}

/**
 * Recognise text in an image.
 * @returns {Promise<{text: string, confidence: number, ms: number}>}
 */
export async function recognize(input) {
  const started = Date.now();
  const image = await preprocess(input);
  const worker = await getWorker();
  // tesseract workers process one job at a time; serialise requests
  const job = queue.then(() => worker.recognize(image));
  queue = job.catch(() => {});
  const { data } = await job;
  return { text: data.text || '', confidence: Math.round(data.confidence ?? 0), ms: Date.now() - started };
}

export async function shutdownOcr() {
  if (workerPromise) {
    const w = await workerPromise.catch(() => null);
    workerPromise = null;
    if (w) await w.terminate();
  }
}
