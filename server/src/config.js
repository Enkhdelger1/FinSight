import { fileURLToPath } from 'node:url';
import 'dotenv/config';

const config = {
  port: Number(process.env.PORT || 4000),
  databaseUrl: process.env.DATABASE_URL || 'postgres://finance:finance@localhost:5432/finance',
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  ratesApiUrl: process.env.RATES_API_URL || 'https://open.er-api.com/v6/latest',
  ratesTtlHours: Number(process.env.RATES_TTL_HOURS || 12),
  ocrLangs: process.env.OCR_LANGS || 'eng+mon',
  uploadDir: fileURLToPath(new URL('../uploads/', import.meta.url)),
};

if (process.env.NODE_ENV === 'production' && config.jwtSecret === 'dev-secret-change-me') {
  throw new Error('JWT_SECRET must be set in production');
}

export default config;
