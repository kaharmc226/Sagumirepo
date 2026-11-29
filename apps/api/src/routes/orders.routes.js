import { Router } from 'express';
import { createOrder } from '../controllers/orders.controller.js';
import { validate } from '../middleware/validate.js';
import { createOrderSchema } from '../validators/orders.validator.js';

const router = Router();

router.post('/', validate(createOrderSchema), createOrder);

export default router;

