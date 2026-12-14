import { Router } from 'express';
import {
  getPushConfig,
  sendTestPush,
  subscribePush,
  unsubscribePush,
} from '../controllers/adminPush.controller.js';
import { validate } from '../middleware/validate.js';
import { pushSubscribeSchema, pushUnsubscribeSchema } from '../validators/push.validator.js';

const router = Router();

router.get('/public-key', getPushConfig);
router.post('/subscribe', validate(pushSubscribeSchema), subscribePush);
router.delete('/unsubscribe', validate(pushUnsubscribeSchema), unsubscribePush);
router.post('/test', sendTestPush);

export default router;

