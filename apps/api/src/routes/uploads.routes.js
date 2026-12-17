import { Router } from 'express';
import { uploadPaymentProof } from '../controllers/uploads.controller.js';
import { uploadRateLimiter } from '../middleware/rateLimit.js';
import { uploadPaymentProofFile } from '../middleware/upload.js';

const router = Router();

router.post('/payment-proof', uploadRateLimiter, uploadPaymentProofFile, uploadPaymentProof);

export default router;

