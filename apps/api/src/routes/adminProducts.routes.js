import { Router } from 'express';
import {
  listAdminProducts,
  createAdminProduct,
  updateAdminProduct,
  deleteAdminProduct,
  uploadAdminProductImage,
} from '../controllers/adminProducts.controller.js';
import { uploadProductImageFile } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import {
  productIdParamsSchema,
  createAdminProductSchema,
  updateAdminProductSchema,
} from '../validators/adminProducts.validator.js';

const router = Router();

router.get('/', listAdminProducts);
router.post('/upload-image', uploadProductImageFile, uploadAdminProductImage);
router.post('/', validate(createAdminProductSchema, 'body'), createAdminProduct);
router.patch(
  '/:id',
  validate(productIdParamsSchema, 'params'),
  validate(updateAdminProductSchema, 'body'),
  updateAdminProduct,
);
router.delete('/:id', validate(productIdParamsSchema, 'params'), deleteAdminProduct);

export default router;

