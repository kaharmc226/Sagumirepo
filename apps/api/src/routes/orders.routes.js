import { Router } from 'express';
import { createOrder, trackOrder } from '../controllers/orders.controller.js';
import { orderRateLimiter, trackOrderRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { createOrderSchema } from '../validators/orders.validator.js';

const router = Router();

router.post('/', orderRateLimiter, validate(createOrderSchema), createOrder);
router.get('/track/:referenceCode', trackOrderRateLimiter, trackOrder);

export default router;

