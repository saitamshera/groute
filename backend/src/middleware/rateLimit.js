const buckets = new Map();

/**
 * Lightweight in-memory sliding-window rate limiter middleware.
 */
export function createRateLimiter({ windowMs = 15 * 60 * 1000, max = 30, message = 'Too many requests, please try again later.' } = {}) {
  return (req, res, next) => {
    if (process.env.NODE_ENV === 'test') return next();
    const key = `${req.baseUrl}${req.path}:${req.ip || req.socket?.remoteAddress || 'unknown'}`;
    const now = Date.now();
    const entry = buckets.get(key);

    if (!entry || now > entry.resetAt) {
      if (buckets.size > 5000) buckets.clear();
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    entry.count += 1;
    if (entry.count > max) {
      return res.status(429).json({ error: message });
    }
    return next();
  };
}

export default createRateLimiter;
