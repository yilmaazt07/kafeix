import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { config } from './config.js';
import { databaseStatus } from './db/client.js';
import { asyncRoute, errorHandler, Errors, notFoundHandler, sendOk } from './http/errors.js';
import { authRoutes } from './routes/auth.js';
import { branchRoutes } from './routes/branches.js';
import { categoryRoutes } from './routes/categories.js';
import { productRoutes } from './routes/products.js';
import { tableRoutes } from './routes/tables.js';
import { orderRoutes } from './routes/orders.js';
import { publicRoutes } from './routes/public.js';
import { kitchenRoutes } from './routes/kitchen.js';
import { reportRoutes } from './routes/reports.js';
import { settingRoutes } from './routes/settings.js';
import { staffRoutes } from './routes/staff.js';
import { uploadDir, uploadRoutes } from './routes/uploads.js';

export const app = express();

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(
  helmet({
    contentSecurityPolicy: config.isProduction ? undefined : false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
app.use(cors({ origin: config.corsOrigin, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

app.get(
  '/api/v1/health',
  asyncRoute(async (_req, res) => {
    const db = await databaseStatus();
    if (db === 'down') throw Errors.internal('Veritabanı bağlantısı kurulamadı.');
    sendOk(res, { status: 'ok', db });
  }),
);

app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/branches', branchRoutes);
app.use('/api/v1/categories', categoryRoutes);
app.use('/api/v1/products', productRoutes);
app.use('/api/v1/tables', tableRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/public', publicRoutes);
app.use('/api/v1/kitchen', kitchenRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/v1/settings', settingRoutes);
app.use('/api/v1/staff', staffRoutes);
app.use('/api/v1/uploads', uploadRoutes);
app.use('/uploads', express.static(uploadDir, { maxAge: '7d', fallthrough: true }));

app.use(notFoundHandler);
app.use(errorHandler);
