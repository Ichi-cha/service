import jwt from 'jsonwebtoken';
import { HttpError } from './errors.js';

export function requireAuth(req, _res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, '');
  if (!token) return next(new HttpError(401, 'Silakan masuk terlebih dahulu.'));

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    next(new HttpError(401, 'Sesi tidak valid atau sudah berakhir.'));
  }
}

export function allowRoles(...roles) {
  return (req, _res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new HttpError(403, 'Anda tidak memiliki izin untuk tindakan ini.'));
    }
    next();
  };
}
