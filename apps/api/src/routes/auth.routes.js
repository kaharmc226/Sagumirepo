import { Router } from 'express';
import { login, me } from '../controllers/auth.controller.js';
import { requireOwnerAuth } from '../middleware/auth.js';
import { authRateLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { loginSchema } from '../validators/auth.validator.js';

const router = Router();

router.post('/login', authRateLimiter, validate(loginSchema), login);
router.get('/me', requireOwnerAuth, me);

export default router;

