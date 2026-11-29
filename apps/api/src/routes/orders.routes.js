import { Router } from 'express';
import { createOrder, trackOrder } from '../controllers/orders.controller.js';
import { validate } from '../middleware/validate.js';
import { createOrderSchema } from '../validators/orders.validator.js';

const router = Router();

router.post('/', validate(createOrderSchema), createOrder);
router.get('/track/:referenceCode', trackOrder);

export default router;

