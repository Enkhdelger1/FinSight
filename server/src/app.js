import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import fs from 'node:fs';
import config from './config.js';
import { requireAuth } from './middleware/auth.js';
import { errorHandler } from './middleware/errors.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import categoryRoutes from './routes/categories.js';
import expenseRoutes from './routes/expenses.js';
import receiptRoutes from './routes/receipts.js';
import currencyRoutes from './routes/currency.js';
import budgetRoutes from './routes/budgets.js';
import notificationRoutes from './routes/notifications.js';
import analyticsRoutes from './routes/analytics.js';

export function createApp() {
  const app = express();
  app.use(helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy: {
      // blob: is needed for local receipt previews and authenticated receipt images
      directives: { 'img-src': ["'self'", 'data:', 'blob:'] },
    },
  }));
  app.use(cors({ origin: config.clientOrigin.split(','), credentials: false }));
  app.use(express.json({ limit: '1mb' }));
  if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes);
  app.use('/api/currency', currencyRoutes);
  app.use('/api/users', requireAuth, userRoutes);
  app.use('/api/categories', requireAuth, categoryRoutes);
  app.use('/api/expenses', requireAuth, expenseRoutes);
  app.use('/api/receipts', requireAuth, receiptRoutes);
  app.use('/api/budgets', requireAuth, budgetRoutes);
  app.use('/api/notifications', requireAuth, notificationRoutes);
  app.use('/api/analytics', requireAuth, analyticsRoutes);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // In production, serve the built React app from ../client/dist
  const dist = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get(/^\/(?!api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
  }

  app.use(errorHandler);
  return app;
}
