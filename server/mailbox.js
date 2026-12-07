import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createDelivery } from './mail.js';
import { asStore } from './sql-store.js';

function localKey(path, create = false) {
  try {
    const key = readFileSync(path);
    if (key.length !== 32) throw new Error('The mailbox encryption key is invalid.');
    return key;
  } catch (error) {
    if (!create || error.code !== 'ENOENT') throw error;
    mkdirSync(dirname(path), {recursive: true});
    try { writeFileSync(path, randomBytes(32), {mode: 0o600, flag: 'wx'}); }
    catch (failure) { if (failure.code !== 'EEXIST') throw failure; }
    return localKey(path);
  }
}

function seal(key, email, password) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(email));
  const data = Buffer.concat([cipher.update(password, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}

function unseal(key, email, data) {
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12)).setAAD(Buffer.from(email));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
}

function gmailDelivery(email, password) {
  return createDelivery({SMTP_HOST: 'smtp.gmail.com', SMTP_PORT: '465', SMTP_USER: email, SMTP_PASS: password, TEST_RECIPIENT: email});
}

export function createMailbox(database, fallback, keySource, createGmail = gmailDelivery) {
  const db = asStore(database);
  const readKey = create => Buffer.isBuffer(keySource) ? keySource : localKey(keySource, create);
  let connecting = false;
  return {
    async getState() {
      const info = {provider: fallback.mode === 'smtp' ? 'configured-smtp' : null, connectable: true, needsReconnect: false};
      const saved = await db.one('SELECT email, encrypted_password FROM connected_mailbox WHERE id=1');
      if (!saved) return {delivery: fallback, info};
      try {
        const password = unseal(readKey(false), saved.email, Buffer.from(saved.encrypted_password));
        return {delivery: createGmail(saved.email, password), info: {...info, provider: 'gmail'}};
      } catch {
        return {delivery: fallback, info: {...info, needsReconnect: true}};
      }
    },
    get connecting() { return connecting; },
    async connect(email, password) {
      connecting = true;
      try {
        const next = createGmail(email, password);
        await next.verify();
        const encrypted = seal(readKey(true), email, password);
        await db.run('INSERT INTO connected_mailbox (id, email, encrypted_password) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET email=excluded.email, encrypted_password=excluded.encrypted_password', email, encrypted);
      } finally {
        connecting = false;
      }
    },
    disconnect() {
      return db.run('DELETE FROM connected_mailbox WHERE id=1');
    },
  };
}
