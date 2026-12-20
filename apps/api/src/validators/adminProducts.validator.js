import Joi from 'joi';

export const productIdParamsSchema = Joi.object({
  id: Joi.string().uuid().required(),
});

const slugField = Joi.string()
  .trim()
  .lowercase()
  .min(2)
  .max(140)
  .pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .messages({
    'string.pattern.base': 'Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung (-)',
  });

export const createAdminProductSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).required().messages({
    'string.empty': 'Nama produk wajib diisi',
    'any.required': 'Nama produk wajib diisi',
  }),
  slug: slugField.optional(),
  description: Joi.string().trim().max(2000).allow('', null).optional(),
  price: Joi.number().integer().min(0).required().messages({
    'number.base': 'Harga harus berupa angka',
    'number.min': 'Harga tidak boleh negatif',
    'any.required': 'Harga wajib diisi',
  }),
  stock: Joi.number().integer().min(0).allow(null).optional().messages({
    'number.base': 'Stok harus berupa angka bulat',
    'number.integer': 'Stok harus berupa angka bulat',
    'number.min': 'Stok tidak boleh negatif',
  }),
  image_url: Joi.string().trim().max(1000).allow('', null).optional(),
  is_available: Joi.boolean().optional(),
});

export const updateAdminProductSchema = Joi.object({
  name: Joi.string().trim().min(2).max(120).optional(),
  slug: slugField.optional(),
  description: Joi.string().trim().max(2000).allow('', null).optional(),
  price: Joi.number().integer().min(0).optional(),
  stock: Joi.number().integer().min(0).allow(null).optional(),
  image_url: Joi.string().trim().max(1000).allow('', null).optional(),
  is_available: Joi.boolean().optional(),
})
  .min(1)
  .messages({
    'object.min': 'Minimal satu field produk harus diubah',
  });

