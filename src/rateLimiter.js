

const DEFAULTS = {
  limit: 5,
  windowMs: 5_000,
  headerName: 'x-user-id',
  maxUserIdLength: 128,
  maxTrackedUsers: 10_000,
};

/**
 * @param {Partial<typeof DEFAULTS>} [options]
 * @returns {import('express').RequestHandler}
 */
export function createRateLimiter(options = {}) {
  const { limit, windowMs, headerName, maxUserIdLength, maxTrackedUsers } = {
    ...DEFAULTS,
    ...options,
  };

  const windows = new Map();

  function makeRoom(now) {
    for (const [userId, window] of windows) {
      if (window.expiresAt > now) break;
      windows.delete(userId);
    }

    while (windows.size >= maxTrackedUsers) {
      windows.delete(windows.keys().next().value);
    }
  }

  return function rateLimiter(req, res, next) {
    const userId = readUserId(req, headerName, maxUserIdLength);
    if (userId === null) {
      return res.status(400).json({ error: `Missing or invalid ${headerName} header` });
    }

    const now = Date.now();
    let window = windows.get(userId);

    if (window === undefined || window.expiresAt <= now) {
      windows.delete(userId);
      makeRoom(now);
      window = { count: 0, expiresAt: now + windowMs };
      windows.set(userId, window);
    }

    const retryAfterSeconds = Math.ceil((window.expiresAt - now) / 1000);
    res.set({
      'X-RateLimit-Limit': String(limit),
      'X-RateLimit-Remaining': String(Math.max(0, limit - window.count - 1)),
      'X-RateLimit-Reset': String(retryAfterSeconds),
    });

    if (window.count >= limit) {
      res.set('Retry-After', String(retryAfterSeconds));
      return res.status(429).json({ error: 'Rate limit exceeded' });
    }

    window.count += 1;
    next();
  };
}

/**
 * Header values are untrusted: reject anything absent, empty or oversized
 * rather than letting it become a map key. Returns null when invalid.
 */
function readUserId(req, headerName, maxLength) {
  const raw = req.get(headerName);
  if (typeof raw !== 'string') return null;

  const userId = raw.trim();
  if (userId.length === 0 || userId.length > maxLength) return null;

  return userId;
}
