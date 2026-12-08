import type { Request, Response, NextFunction } from 'express';

const rateWindows = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(maxRequests: number, windowMs: number, scope?: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'anon'}:${scope || req.baseUrl || req.path}`;
    const now = Date.now();
    const entry = rateWindows.get(key);
    if (!entry || now > entry.resetAt) {
      rateWindows.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    entry.count += 1;
    if (entry.count > maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please pause briefly and try again.',
        code: 'RATE_LIMITED',
      });
    }
    return next();
  };
}
