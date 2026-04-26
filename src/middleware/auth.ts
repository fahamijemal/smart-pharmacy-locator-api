import { Request, Response, NextFunction } from 'express';
import { supabase } from '../config/supabase';
import { sendUnauthorized } from '../utils/response';
import { logger } from '../config/logger';

export async function authMiddleware(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    sendUnauthorized(res, 'Missing or malformed Authorization header');
    return;
  }

  const token = authHeader.split(' ')[1];

  if (!token) {
    sendUnauthorized(res, 'Missing token');
    return;
  }

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser(token);

    if (error || !user) {
      sendUnauthorized(res, 'Invalid or expired token');
      return;
    }

    req.user = user;
    req.userId = user.id;

    next();
  } catch (err) {
    logger.error({ err }, 'Auth middleware error');
    sendUnauthorized(res, 'Token verification failed');
  }
}
