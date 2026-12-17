import { Router } from 'express';
import {
  getAnalyticsSummary,
  getSalesTrend,
  getStockForecast,
} from '../controllers/adminAnalytics.controller.js';
import { validate } from '../middleware/validate.js';
import {
  analyticsQuerySchema,
  stockForecastQuerySchema,
} from '../validators/adminAnalytics.validator.js';

const router = Router();

router.get('/summary', validate(analyticsQuerySchema, 'query'), getAnalyticsSummary);
router.get('/sales-trend', validate(analyticsQuerySchema, 'query'), getSalesTrend);
router.get('/stock-forecast', validate(stockForecastQuerySchema, 'query'), getStockForecast);

export default router;

