import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { supabase } from '../config/supabase.js';
import { AppError } from '../utils/AppError.js';

/**
 * Authenticate an Owner account using email and password and issue a JWT.
 */
export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const { data: owner, error } = await supabase
      .from('owner_users')
      .select('id, email, name, password_hash')
      .eq('email', email)
      .maybeSingle();

    if (error) {
      console.error('[Supabase] login:', error);
      throw new AppError(500, 'INTERNAL_ERROR', 'Gagal memverifikasi akun');
    }

    if (!owner) {
      throw new AppError(401, 'UNAUTHORIZED', 'Email atau password salah');
    }

    const passwordMatches = await bcrypt.compare(password, owner.password_hash);
    if (!passwordMatches) {
      throw new AppError(401, 'UNAUTHORIZED', 'Email atau password salah');
    }

    const token = jwt.sign(
      { sub: owner.id, email: owner.email, role: 'owner' },
      env.jwtSecret,
      { expiresIn: env.jwtExpiresIn },
    );

    return res.json({
      success: true,
      data: {
        token,
        user: {
          id: owner.id,
          email: owner.email,
          name: owner.name,
        },
      },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * Return the currently authenticated Owner profile from the verified JWT.
 */
export function me(req, res) {
  return res.json({
    success: true,
    data: {
      user: req.user,
    },
  });
}

