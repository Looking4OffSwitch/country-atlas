import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import { emptyStudy, isStudy } from './dist/progress-state.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
const secure = process.env.NODE_ENV === 'production';
const cookieName = secure ? '__Host-atlas_session' : 'atlas_session';
const lifetime = 30 * 86400;
const dataDir = resolve(process.env.DATA_DIR ?? 'data');
mkdirSync(dataDir, { recursive: true, mode: 0o700 });
const db = new DatabaseSync(resolve(dataDir, 'atlas.sqlite'));
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;
  PRAGMA busy_timeout = 3000;
  CREATE TABLE IF NOT EXISTS accounts (
    username TEXT PRIMARY KEY,
    salt TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    progress TEXT NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE IF NOT EXISTS sessions (
    digest TEXT PRIMARY KEY,
    username TEXT NOT NULL REFERENCES accounts(username) ON DELETE CASCADE,
    expires INTEGER NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
`);
const accountByName = db.prepare('SELECT * FROM accounts WHERE username = ?');
const sessionAccount = db.prepare(`
  SELECT accounts.username, accounts.progress, accounts.revision
  FROM sessions JOIN accounts USING (username) WHERE digest = ? AND expires > ?
`);
const addAccount = db.prepare('INSERT OR IGNORE INTO accounts VALUES (?, ?, ?, ?, 0)');
const addSession = db.prepare('INSERT INTO sessions VALUES (?, ?, ?)');
const removeSession = db.prepare('DELETE FROM sessions WHERE digest = ?');
const removeExpired = db.prepare('DELETE FROM sessions WHERE expires <= ?');
const updateProgress = db.prepare(`
  UPDATE accounts SET progress = ?, revision = revision + 1 WHERE username = ? AND revision = ?
`);
const encode = value => JSON.stringify(value);
const digest = token => createHash('sha256').update(token).digest('hex');
const derive = promisify(scrypt);
const passwordHash = (password, salt) => derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 });
const empty = encode(emptyStudy());
const time = () => Math.floor(Date.now() / 1000);
const staticFiles = new Map([
  ['/', 'text/html; charset=utf-8'], ['/index.html', 'text/html; charset=utf-8'],
  ['/style.css', 'text/css; charset=utf-8'], ['/app.js', 'text/javascript; charset=utf-8'],
  ['/study.js', 'text/javascript; charset=utf-8'], ['/progress-state.js', 'text/javascript; charset=utf-8'],
  ['/account.js', 'text/javascript; charset=utf-8'], ['/maps.js', 'text/javascript; charset=utf-8'],
  ['/curriculum.js', 'text/javascript; charset=utf-8'], ['/assets/atlas.json', 'application/json'],
  ['/assets/compass.svg', 'image/svg+xml'], ['/assets/dm-sans.woff2', 'font/woff2'],
  ['/assets/OFL-DMSans.txt', 'text/plain; charset=utf-8'],
]);
const authLimit = new Map();
let activeHashes = 0;
setInterval(() => {
  for (const [ip, entry] of authLimit) if (entry.until <= time()) authLimit.delete(ip);
  removeExpired.run(time());
}, 60_000).unref();

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(encode(value));
}

async function readJSON(req, maxBytes) {
  if (req.headers['x-country-atlas'] !== '1' || req.headers['content-type']?.split(';')[0] !== 'application/json' ||
      (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
    throw new RequestError(403, 'Send this request from Country Atlas.');
  }
  if (Number(req.headers['content-length']) > maxBytes) throw new RequestError(413, 'Request is too large.');
  const chunks = [];
  let size = 0;
  // Leaving the iterator open allows the server to return a 413 for chunked requests.
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) throw new RequestError(413, 'Request is too large.');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString());
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {
    // All malformed request bodies receive the same response.
  }
  throw new RequestError(400, 'Invalid request body.');
}

function sessionDigest(req) {
  const token = req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(cookieName + '='))
    ?.slice(cookieName.length + 1);
  return token && /^[0-9a-f]{64}$/.test(token) ? digest(token) : '';
}

function sendCookie(res, token, age) {
  res.setHeader('Set-Cookie', `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`);
}

function snapshot(account) {
  return { username: account.username, progress: JSON.parse(account.progress), revision: account.revision };
}

function rateLimit(req, create) {
  const forwarded = process.env.TRUST_PROXY === '1' && req.headers['x-forwarded-for'];
  const ip = (typeof forwarded === 'string' && forwarded.split(',').at(-1).trim()) || req.socket.remoteAddress;
  const now = time();
  const saved = authLimit.get(ip);
  const entry = saved?.until > now ? saved : { until: now + 600, attempts: 0, signups: 0 };
  if (entry.attempts >= 25 || (create && entry.signups >= 8) || activeHashes >= 4) {
    throw new RequestError(429, 'Too many sign-in attempts. Try again shortly.');
  }
  entry.attempts += 1;
  if (create) entry.signups += 1;
  authLimit.set(ip, entry);
}

async function signIn(req, res, body, create, previousSession) {
  const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
  const { password, progress } = body;
  if (!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(username) || typeof password !== 'string' || password.length > 128 ||
      password.length < (create ? 15 : 1)) {
    throw new RequestError(400, create
      ? 'Use a 3–32 character username and a passphrase with at least 15 characters.'
      : 'Enter a username and passphrase.');
  }
  if (create && progress !== undefined && !isStudy(progress)) throw new RequestError(400, 'Invalid browser progress.');
  rateLimit(req, create);
  const account = create ? null : accountByName.get(username);
  const salt = account?.salt ?? randomBytes(16).toString('hex');
  activeHashes += 1;
  let hash;
  try {
    hash = await passwordHash(password, salt);
  } finally {
    activeHashes -= 1;
  }
  if (create) {
    const result = addAccount.run(username, salt, hash.toString('hex'), progress ? encode(progress) : empty);
    if (!result.changes) throw new RequestError(409, 'That username is already taken.');
  } else if (!account || !timingSafeEqual(hash, Buffer.from(account.password_hash, 'hex'))) {
    throw new RequestError(401, 'Username or passphrase is incorrect.');
  }
  if (previousSession) removeSession.run(previousSession);
  const token = randomBytes(32).toString('hex');
  addSession.run(digest(token), username, time() + lifetime);
  sendCookie(res, token, lifetime);
  json(res, create ? 201 : 200, snapshot(account ?? accountByName.get(username)));
}

async function api(req, res, path) {
  const token = sessionDigest(req);
  if (req.method === 'GET' && path === '/api/session') {
    const account = token && sessionAccount.get(token, time());
    return json(res, 200, account ? snapshot(account) : { username: null });
  }

  const action = new Map([
    ['/api/register', 'POST'], ['/api/login', 'POST'], ['/api/logout', 'POST'],
    ['/api/progress', 'PUT'], ['/api/progress/reset', 'POST'],
  ]).get(path);
  if (action !== req.method) throw new RequestError(404, 'Not found.');
  const body = await readJSON(req, 256 * 1024);
  if (path === '/api/register' || path === '/api/login') {
    return signIn(req, res, body, path === '/api/register', token);
  }

  const account = token && sessionAccount.get(token, time());
  if (!account) throw new RequestError(401, 'Sign in again to save your progress.');
  if (body.username !== account.username) throw new RequestError(409, 'The signed-in account changed.');
  if (path === '/api/logout') {
    removeSession.run(token);
    sendCookie(res, '', 0);
    return json(res, 200, { username: null });
  }
  const resetting = path === '/api/progress/reset';
  if (!Number.isSafeInteger(body.revision) || (!resetting && !isStudy(body.progress))) {
    throw new RequestError(400, 'Invalid progress.');
  }
  const progress = resetting ? empty : encode(body.progress);
  if (account.revision === body.revision + 1 && progress === account.progress) {
    return json(res, 200, resetting ? { revision: account.revision, progress: emptyStudy() } : { revision: account.revision });
  }
  const { changes } = updateProgress.run(progress, account.username, body.revision);
  if (!changes) throw new RequestError(409, 'Progress changed in another tab or device.');
  const revision = body.revision + 1;
  return json(res, 200, resetting ? { revision, progress: emptyStudy() } : { revision });
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (path === '/health' && req.method === 'GET') {
      db.prepare('SELECT 1').get();
      return json(res, 200, { status: 'ok' });
    }
    if (path.startsWith('/api/')) return await api(req, res, path);
    const type = staticFiles.get(path);
    if (!type || !['GET', 'HEAD'].includes(req.method)) throw new RequestError(404, 'Not found.');
    const file = path === '/' ? '/index.html' : path;
    const contents = await readFile(new URL(`./dist${file}`, import.meta.url));
    res.writeHead(200, { 'Content-Type': type, 'Content-Length': contents.length, 'Cache-Control': 'no-cache' });
    res.end(req.method === 'HEAD' ? undefined : contents);
  } catch (error) {
    if (!(error instanceof RequestError)) console.error(error);
    if (!res.headersSent) json(res, error.status ?? 500, { message: error.status ? error.message : 'Something went wrong. Try again.' });
  }
});
server.requestTimeout = 15_000;
server.listen(port, host, () => console.log(`Country Atlas listening on http://${host}:${server.address().port}`));
