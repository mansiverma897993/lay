import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const cookie = 'founderrelay_session';
const lifetime = 7 * 24 * 60 * 60 * 1000;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const digest = value => createHash('sha256').update(value).digest();

function sessionKey(req) {
  const value = (req.get('Cookie') ?? '').split(';').map(part => part.trim()).find(part => part.startsWith(`${cookie}=`))?.slice(cookie.length + 1);
  return value && /^[a-f\d]{64}$/i.test(value) ? digest(value).toString('hex') : '';
}

export function mountAuth(app, db, {secureCookie = false, setupToken = ''} = {}) {
  const options = {httpOnly: true, sameSite: 'lax', secure: secureCookie, path: '/'};
  const owner = () => db.one('SELECT email, name, salt, password_hash FROM account WHERE id=1');
  const current = req => db.one('SELECT a.name, a.email FROM sessions s JOIN account a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>?', sessionKey(req), Date.now());
  const attempts = new Map();
  const windowMs = 10 * 60 * 1000;

  function throttle(req, res, next) {
    const now = Date.now();
    for (const [ip, entry] of attempts) if (entry.until <= now) attempts.delete(ip);
    const entry = attempts.get(req.ip) ?? {count: 0, until: now + windowMs};
    if (entry.count >= 12) return res.status(429).json({error: 'Too many attempts. Try again in a few minutes.'});
    entry.count++;
    attempts.set(req.ip, entry);
    next();
  }

  async function describe(account) {
    return {account: account ? {email: account.email, name: account.name} : null, needsSetup: !account && !await owner(), setupProtected: Boolean(setupToken)};
  }

  async function start(req, res, account) {
    const token = randomBytes(32).toString('hex');
    await db.transaction(async tx => {
      await tx.run('DELETE FROM sessions WHERE token_hash=? OR expires_at<=?', sessionKey(req), Date.now());
      await tx.run('INSERT INTO sessions (token_hash, account_id, expires_at) VALUES (?, 1, ?)', digest(token).toString('hex'), Date.now() + lifetime);
    });
    attempts.delete(req.ip);
    res.cookie(cookie, token, {...options, maxAge: lifetime}).json(await describe(account));
  }

  app.get('/api/session', async (req, res) => res.json(await describe(await current(req))));

  app.post('/api/account', throttle, async (req, res) => {
    if (await owner()) return res.status(409).json({error: 'This workspace already has an account. Sign in to continue.'});
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body?.password;
    if (setupToken && (typeof req.body?.setupToken !== 'string' || !timingSafeEqual(digest(req.body.setupToken), digest(setupToken)))) {
      return res.status(403).json({error: 'The workspace setup code is incorrect.'});
    }
    if (!name || name.length > 80 || /[\x00-\x1f\x7f]/.test(name) || email.length > 254 || !emailPattern.test(email) || typeof password !== 'string' || password.length < 12 || password.length > 128) {
      return res.status(400).json({error: 'Enter your name, a valid email address, and a password with 12 to 128 characters.'});
    }
    const salt = randomBytes(16).toString('hex');
    const hash = (await derive(password, salt, 64)).toString('hex');
    const result = await db.run('INSERT OR IGNORE INTO account (id, name, email, salt, password_hash) VALUES (1, ?, ?, ?, ?)', name, email, salt, hash);
    if (!result.changes) return res.status(409).json({error: 'This workspace already has an account. Sign in to continue.'});
    await start(req, res, {name, email});
  });

  app.post('/api/session', throttle, async (req, res) => {
    const account = await owner();
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = req.body?.password;
    if (!account || typeof password !== 'string' || password.length > 128) return res.status(401).json({error: 'The email or password is incorrect.'});
    const hash = await derive(password, account.salt, 64);
    if (email !== account.email || !timingSafeEqual(hash, Buffer.from(account.password_hash, 'hex'))) return res.status(401).json({error: 'The email or password is incorrect.'});
    await start(req, res, account);
  });

  app.delete('/api/session', async (req, res) => {
    await db.run('DELETE FROM sessions WHERE token_hash=?', sessionKey(req));
    res.clearCookie(cookie, options).json(await describe(null));
  });

  app.use('/api', async (req, res, next) => {
    const account = await current(req);
    if (!account) return res.status(401).json({error: 'Sign in to access your workspace.'});
    res.locals.account = account;
    next();
  });
}
