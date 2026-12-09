import express from 'express';
import cors from 'cors';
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
import { requireOwnerAuth } from './middleware/auth.js';

const app = express();

app.use(
  cors({
    origin: env.corsOrigin.split(',').map((o) => o.trim()),
    credentials: true,
  }),
);
app.use(express.json());

app.get('/api/v1/health', (_req, res) => {
  res.json({
    success: true,
    data: {
      status: 'ok',
      service: 'sagumi-api',
      env: env.nodeEnv,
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

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
