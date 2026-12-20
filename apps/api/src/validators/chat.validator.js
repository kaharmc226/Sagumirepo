import Joi from 'joi';

export const chatMessageSchema = Joi.object({
  session_id: Joi.string()
    .trim()
    .min(4)
    .max(128)
    .pattern(/^[a-zA-Z0-9_-]+$/)
    .required(),
  message: Joi.string().trim().min(1).max(1000).required(),
});

