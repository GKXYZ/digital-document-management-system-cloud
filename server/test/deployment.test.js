const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

test('preflight, database outage, retry and protected routes', async (t) => {
  for (const key of ['MONGO_URI', 'JWT_SECRET', 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY', 'AWS_REGION', 'AWS_S3_BUCKET']) {
    process.env[key] = 'test-only';
  }
  delete process.env.EMAIL_PASS;
  process.env.VERCEL = '1';
  process.env.CLIENT_URL = 'https://client.example';
  let attempts = 0;
  t.mock.method(mongoose, 'connect', async () => {
    if (++attempts === 1) throw new Error('Simulated outage');
  });
  const app = require('../api/index');
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await require('node:events').once(server, 'listening');
  const api = 'http://127.0.0.1:' + server.address().port + '/api';
  const headers = { Origin: process.env.CLIENT_URL };
  const preflight = await fetch(api + '/auth/login', { method: 'OPTIONS', headers });
  assert.equal(preflight.status, 204);
  assert.equal(attempts, 0);
  const failed = await fetch(api + '/health', { headers });
  assert.equal(failed.status, 503);
  assert.equal(failed.headers.get('access-control-allow-origin'), headers.Origin);
  assert.equal((await failed.json()).success, false);
  assert.equal((await fetch(api + '/health')).status, 200);
  assert.equal(attempts, 2);
  for (const route of ['send-otp', 'resend-otp']) {
    const post = body => fetch(api + '/auth/' + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal((await post({})).status, 400);
    assert.equal((await post({ email: 'invalid' })).status, 400);
    assert.equal((await post({ email: 'test@example.com' })).status, 503);
  }
  for (const path of ['/auth/me', '/documents']) {
    assert.equal((await fetch(api + path)).status, 401);
  }
});
