import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import productsRouter from './routes/products.routes.js';
import uploadsRouter from './routes/uploads.routes.js';
import ordersRouter from './routes/orders.routes.js';
import chatRouter from './routes/chat.routes.js';
import authRouter from './routes/auth.routes.js';
import adminOrdersRouter from './routes/adminOrders.routes.js';
import adminAnalyticsRouter from './routes/adminAnalytics.routes.js';
import adminProductsRouter from './routes/adminProducts.routes.js';
import adminPushRouter from './routes/adminPush.routes.js';
import { requireOwnerAuth } from './middleware/auth.js';

const app = express();

// Behind Vercel/Render reverse proxies, trust first hop so per-IP rate limiting uses client IP
app.set('trust proxy', 1);

const allowedOrigins = new Set(
  env.corsOrigin
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean),
);

app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }
      const normalized = origin.replace(/\/+$/, '');
      if (allowedOrigins.has(normalized)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: '100kb' }));

app.get('/api/v1/health', (_req, res) => {
  res.json({
    success: true,
    data: {
      status: 'ok',
      service: 'sagumi-api',
      env: env.nodeEnv,
      runtime: process.env.VERCEL ? 'vercel' : process.env.RENDER ? 'render' : 'node',
    },
  });
});

app.use('/api/v1/products', productsRouter);
app.use('/api/v1/uploads', uploadsRouter);
app.use('/api/v1/orders', ordersRouter);
app.use('/api/v1/chat', chatRouter);
app.use('/api/v1/auth', authRouter);

// Protect all /api/v1/admin/* endpoints with Owner JWT authentication
app.use('/api/v1/admin', requireOwnerAuth);
app.use('/api/v1/admin/orders', adminOrdersRouter);
app.use('/api/v1/admin/analytics', adminAnalyticsRouter);
app.use('/api/v1/admin/products', adminProductsRouter);
app.use('/api/v1/admin/push', adminPushRouter);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
