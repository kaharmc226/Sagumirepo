import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/**
 * Verify Owner JWT from the Authorization Bearer header and attach `req.user`.
 */
export function requireOwnerAuth(req, _res, next) {
  const authHeader = req.headers.authorization;
  const match = typeof authHeader === 'string' ? authHeader.match(/^Bearer\s+(.+)$/i) : null;
  const token = match ? match[1].trim() : '';

  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Token autentikasi tidak ditemukan'));
  }

  try {
    const payload = jwt.verify(token, env.jwtSecret);
    if (!payload || typeof payload !== 'object' || !payload.sub || payload.role !== 'owner') {
      return next(new AppError(401, 'UNAUTHORIZED', 'Token autentikasi tidak valid'));
    }

    req.user = {
      id: payload.sub,
      email: payload.email,
      role: payload.role,
    };

    return next();
  } catch (err) {
    if (err?.name === 'TokenExpiredError') {
      return next(
        new AppError(401, 'UNAUTHORIZED', 'Sesi login telah kedaluwarsa, silakan login kembali'),
      );
    }

    return next(new AppError(401, 'UNAUTHORIZED', 'Token autentikasi tidak valid'));
  }
}

