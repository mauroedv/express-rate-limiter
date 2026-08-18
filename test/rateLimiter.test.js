import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { createApp } from '../src/app.js';

// Short window so the reset test doesn't sit around for 5 seconds.
const LIMIT = 3;
const WINDOW_MS = 200;

describe('rate limiter', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = createApp({ limit: LIMIT, windowMs: WINDOW_MS }).listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/`;
  });

  after(() => server.close());

  const get = (userId) =>
    fetch(baseUrl, userId === undefined ? {} : { headers: { 'X-User-Id': userId } });

  it('allows requests up to the limit, then rejects with 429', async () => {
    for (let i = 0; i < LIMIT; i++) {
      const res = await get('alice');
      assert.equal(res.status, 200);
      assert.match((await res.json()).currentDateTime, /^\d{4}-\d{2}-\d{2}T/);
    }

    const blocked = await get('alice');
    assert.equal(blocked.status, 429);
    assert.deepEqual(await blocked.json(), { error: 'Rate limit exceeded' });
    assert.equal(blocked.headers.get('x-ratelimit-remaining'), '0');
  });

  it('counts each user separately and resets after the window', async () => {
    for (let i = 0; i < LIMIT; i++) assert.equal((await get('bob')).status, 200);
    assert.equal((await get('bob')).status, 429);

    // Carol has her own window and is unaffected by Bob hitting the limit.
    assert.equal((await get('carol')).status, 200);

    await sleep(WINDOW_MS + 20);
    assert.equal((await get('bob')).status, 200);
  });

  it('evicts the oldest window once the tracked-user cap is reached', async () => {
    const bounded = createApp({ limit: 1, windowMs: 60_000, maxTrackedUsers: 2 }).listen(0);
    await new Promise((resolve) => bounded.once('listening', resolve));
    const url = `http://127.0.0.1:${bounded.address().port}/`;
    const hit = (userId) => fetch(url, { headers: { 'X-User-Id': userId } });

    assert.equal((await hit('dave')).status, 200);
    assert.equal((await hit('dave')).status, 429);

    // Two fresh ids push dave's window out of the map, so his count is gone.
    // Bounded memory costs us this: the cap is a memory guard, not a
    // guarantee that a long-idle window survives.
    await hit('erin');
    await hit('frank');
    assert.equal((await hit('dave')).status, 200);

    bounded.close();
  });

  // A plain object keyed by user input would inherit Object.prototype members,
  // so an id of `toString` reads back a function, `count` comes out undefined
  // and the comparison never trips: unlimited requests. A Map has no prototype
  // chain to walk. This guards the store type, not the id validation.
  it('rate-limits ids that collide with Object.prototype members', async () => {
    for (const userId of ['toString', '__proto__', 'constructor']) {
      for (let i = 0; i < LIMIT; i++) {
        assert.equal((await get(userId)).status, 200, `${userId} request ${i + 1}`);
      }
      assert.equal((await get(userId)).status, 429, `${userId} over limit`);
    }
  });

  it('rejects a missing or blank user id with 400', async () => {
    assert.equal((await get(undefined)).status, 400);
    assert.equal((await get('   ')).status, 400);
    assert.equal((await get('x'.repeat(129))).status, 400);
  });
});
