import Joi from 'joi';

export const ORDER_STATUSES = [
  'MENUNGGU_KONFIRMASI',
  'DIPROSES',
  'SIAP_DIKIRIM',
  'SELESAI',
  'DIBATALKAN',
];

export const ALLOWED_STATUS_TRANSITIONS = {
  MENUNGGU_KONFIRMASI: ['DIPROSES', 'DIBATALKAN'],
  DIPROSES: ['SIAP_DIKIRIM', 'DIBATALKAN'],
  SIAP_DIKIRIM: ['SELESAI'],
  SELESAI: [],
  DIBATALKAN: [],
};

export const listAdminOrdersQuerySchema = Joi.object({
  status: Joi.string()
    .valid(...ORDER_STATUSES)
    .optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

export const orderIdParamsSchema = Joi.object({
  id: Joi.string().uuid().required(),
});

export const updateOrderStatusSchema = Joi.object({
  status: Joi.string()
    .valid(...ORDER_STATUSES)
    .required(),
  note: Joi.string().trim().max(500).allow('', null).optional(),
});

