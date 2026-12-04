import { Router } from 'express';
import {
  getAnalyticsSummary,
  getSalesTrend,
} from '../controllers/adminAnalytics.controller.js';
import { validate } from '../middleware/validate.js';
import { analyticsQuerySchema } from '../validators/adminAnalytics.validator.js';

const router = Router();

router.get('/summary', validate(analyticsQuerySchema, 'query'), getAnalyticsSummary);
router.get('/sales-trend', validate(analyticsQuerySchema, 'query'), getSalesTrend);

export default router;

