import express from 'express';

import { createRateLimiter } from './rateLimiter.js';

/**
 * @param {Parameters<typeof createRateLimiter>[0]} [rateLimitOptions]
 */
export function createApp(rateLimitOptions) {
  const app = express();

  app.disable('x-powered-by');
  app.use(createRateLimiter(rateLimitOptions));

  app.get('/', (_req, res) => {
    res.json({ currentDateTime: new Date().toISOString() });
  });

  return app;
}
