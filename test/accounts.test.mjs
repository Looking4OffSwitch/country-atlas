import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { test } from 'node:test';
import { emptyStudy } from '../dist/progress-state.js';

async function start(dataDir) {
  const child = spawn(process.execPath, ['server.mjs'], {
    env: { ...process.env, DATA_DIR: dataDir, PORT: '0', HOST: '127.0.0.1', NODE_ENV: 'production' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  const lines = createInterface({ input: child.stdout });
  const [url] = await Promise.race([
    once(lines, 'line').then(([line]) => [line.split(' ').at(-1)]),
    once(child, 'exit').then(() => { throw new Error('Server stopped before startup'); }),
  ]);
  return {
    url,
    async stop() {
      const exit = once(child, 'exit');
      child.kill();
      await exit;
    },
  };
}

test('accounts isolate, persist, and reset progress without allowing stale writes', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-test-'));
  let server = await start(dir);
  t.after(async () => {
    await server.stop();
    await rm(dir, { recursive: true, force: true });
  });
  async function api(path, { method = 'GET', body, cookie, header = true } = {}) {
    const response = await fetch(`${server.url}/api/${path}`, {
      method, headers: {
        ...(cookie && { Cookie: cookie }),
        ...(body && { 'Content-Type': 'application/json' }),
        ...(header && { 'X-Country-Atlas': '1' }),
      }, ...(body && { body: JSON.stringify(body) }),
    });
    const setCookie = response.headers.get('set-cookie');
    return { status: response.status, data: await response.json(), setCookie, cookie: setCookie?.split(';')[0] };
  }
  const password = 'an ephemeral test passphrase';
  const first = await api('register', { method: 'POST', body: { username: 'learner-one', password } });
  const imported = { ...emptyStudy(), completed: { 2: '2026-12-01' } };
  const second = await api('register', { method: 'POST', body: { username: 'learner-two', password, progress: imported } });
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  assert.match(first.setCookie, /^__Host-atlas_session=.*HttpOnly.*SameSite=Lax.*Secure$/);
  assert.equal((await api('session')).data.username, null);
  assert.equal((await api('session', { cookie: second.cookie })).data.progress.completed[2], '2026-12-01');
  const progress = { ...emptyStudy(), completed: { 1: '2026-12-01' } };
  const body = { username: 'learner-one', revision: 0, progress };
  const save = { method: 'PUT', cookie: first.cookie, body };
  assert.equal((await api('progress', { ...save, header: false })).status, 403);
  assert.equal((await api('progress', { ...save, cookie: second.cookie })).status, 409);
  assert.deepEqual((await api('progress', save)).data, { revision: 1 });
  assert.deepEqual((await api('progress', save)).data, { revision: 1 });

  await server.stop();
  server = await start(dir);
  const sameAccount = await api('login', { method: 'POST', body: { username: 'learner-one', password } });
  assert.deepEqual(sameAccount.data.progress.completed, progress.completed);
  const reset = await api('progress/reset', { method: 'POST', cookie: sameAccount.cookie,
    body: { username: 'learner-one', revision: 1 } });
  assert.deepEqual(reset.data, { revision: 2, progress: emptyStudy() });
  assert.equal((await api('progress', { ...save, body: { ...body, revision: 1 } })).status, 409);
  assert.deepEqual((await api('session', { cookie: first.cookie })).data.progress, emptyStudy());
  assert.deepEqual((await api('session', { cookie: second.cookie })).data.progress, imported);
  await api('logout', { method: 'POST', cookie: sameAccount.cookie, body: { username: 'learner-one' } });
  assert.equal((await api('session', { cookie: sameAccount.cookie })).data.username, null);
});
