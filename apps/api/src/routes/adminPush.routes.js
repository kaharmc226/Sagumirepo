import { Router } from 'express';
import {
  getPushConfig,
  sendTestPush,
  subscribePush,
  unsubscribePush,
} from '../controllers/adminPush.controller.js';
import { validate } from '../middleware/validate.js';
import { subscribePushSchema, unsubscribePushSchema } from '../validators/adminPush.validator.js';

const router = Router();

router.get('/config', getPushConfig);
router.post('/subscribe', validate(subscribePushSchema, 'body'), subscribePush);
router.delete('/subscribe', validate(unsubscribePushSchema, 'body'), unsubscribePush);
router.post('/test', sendTestPush);

export default router;

