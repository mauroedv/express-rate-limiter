# Express Rate Limiter

Per-user fixed-window rate limiting middleware for Express. No third-party
rate-limiting libraries, in-memory only, single process.

**Rule:** 5 requests per user per 5-second window. Over the limit → `429` with
`{"error":"Rate limit exceeded"}`. Under it → `{"currentDateTime":"<ISO 8601>"}`.

## Run

```bash
npm install
npm start          # PORT=3000 by default
npm test
```

## Try it

Allowed request:

```bash
curl -i -H "X-User-Id: alice" http://localhost:3000/
```

Trip the limit (6 requests in a row — the 6th returns 429):

```bash
for i in $(seq 6); do curl -s -o /dev/null -w "%{http_code}\n" -H "X-User-Id: alice" http://localhost:3000/; done
```

Counters are per user, so another id is unaffected:

```bash
curl -s -H "X-User-Id: bob" http://localhost:3000/
```

Wait 5 seconds and alice's window resets.

## Layout

| File | Purpose |
| --- | --- |
| `src/rateLimiter.js` | The middleware — window bookkeeping and header validation |
| `src/app.js` | Express app wiring (middleware + the one route) |
| `src/server.js` | Process entry point |
| `test/rateLimiter.test.js` | `node:test` integration tests over a real listener |
