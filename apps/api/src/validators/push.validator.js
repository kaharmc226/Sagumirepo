import Joi from 'joi';

export const pushSubscribeSchema = Joi.object({
  endpoint: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .max(2048)
    .required()
    .messages({
      'string.uri': 'Endpoint notifikasi tidak valid',
      'any.required': 'Endpoint notifikasi wajib diisi',
    }),
  keys: Joi.object({
    p256dh: Joi.string().trim().min(10).max(512).required().messages({
      'any.required': 'Kunci p256dh wajib diisi',
    }),
    auth: Joi.string().trim().min(6).max(256).required().messages({
      'any.required': 'Kunci auth wajib diisi',
    }),
  })
    .required()
    .messages({
      'any.required': 'Objek keys langganan wajib diisi',
    }),
});

export const pushUnsubscribeSchema = Joi.object({
  endpoint: Joi.string()
    .uri({ scheme: ['http', 'https'] })
    .max(2048)
    .required()
    .messages({
      'string.uri': 'Endpoint notifikasi tidak valid',
      'any.required': 'Endpoint notifikasi wajib diisi',
    }),
});

