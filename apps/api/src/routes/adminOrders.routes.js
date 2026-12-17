import { Router } from 'express';
import {
  getAdminOrderDetail,
  listAdminOrders,
  updateAdminOrderStatus,
} from '../controllers/adminOrders.controller.js';
import { validate } from '../middleware/validate.js';
import {
  listAdminOrdersQuerySchema,
  orderIdParamsSchema,
  updateOrderStatusSchema,
} from '../validators/adminOrders.validator.js';

const router = Router();

router.get('/', validate(listAdminOrdersQuerySchema, 'query'), listAdminOrders);
router.get('/:id', validate(orderIdParamsSchema, 'params'), getAdminOrderDetail);
router.patch(
  '/:id/status',
  validate(orderIdParamsSchema, 'params'),
  validate(updateOrderStatusSchema, 'body'),
  updateAdminOrderStatus,
);

export default router;

