import Joi from 'joi';

export const createOrderSchema = Joi.object({
  customer_name: Joi.string().trim().min(2).max(120).required(),
  customer_phone: Joi.string()
    .trim()
    .pattern(/^[0-9+\-\s()]{8,20}$/)
    .required(),
  address: Joi.string().trim().min(5).max(500).required(),
  notes: Joi.string().trim().max(500).allow('', null).optional(),
  payment_proof_url: Joi.string()
    .trim()
    .pattern(/^proofs\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/i)
    .required(),
  items: Joi.array()
    .min(1)
    .max(50)
    .items(
      Joi.object({
        product_id: Joi.string().uuid().required(),
        qty: Joi.number().integer().min(1).max(1000).required(),
      }),
    )
    .required(),
});

