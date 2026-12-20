import Joi from 'joi';

export const subscribePushSchema = Joi.object({
  endpoint: Joi.string()
    .trim()
    .uri({ scheme: ['https'] })
    .max(2048)
    .required()
    .messages({
      'string.uri': 'Endpoint push harus berupa URL HTTPS yang valid',
      'string.max': 'Endpoint push terlalu panjang',
      'any.required': 'Endpoint push wajib diisi',
    }),
  keys: Joi.object({
    p256dh: Joi.string().trim().min(10).max(512).required().messages({
      'string.min': 'Key p256dh tidak valid',
      'any.required': 'Key p256dh wajib diisi',
    }),
    auth: Joi.string().trim().min(6).max(256).required().messages({
      'string.min': 'Key auth tidak valid',
      'any.required': 'Key auth wajib diisi',
    }),
  })
    .required()
    .messages({
      'any.required': 'Object keys push wajib diisi',
    }),
  user_agent: Joi.string().trim().max(512).allow('', null).optional(),
});

export const unsubscribePushSchema = Joi.object({
  endpoint: Joi.string()
    .trim()
    .uri({ scheme: ['https'] })
    .max(2048)
    .required()
    .messages({
      'string.uri': 'Endpoint push harus berupa URL HTTPS yang valid',
      'string.max': 'Endpoint push terlalu panjang',
      'any.required': 'Endpoint push wajib diisi',
    }),
});

