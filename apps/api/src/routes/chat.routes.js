import { Router } from 'express';
import { sendChatMessage } from '../controllers/chat.controller.js';
import { chatRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { chatMessageSchema } from '../validators/chat.validator.js';

const router = Router();

router.post('/', chatRateLimiter, validate(chatMessageSchema), sendChatMessage);

export default router;

