import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import express from 'express';
import { createApp } from './app.js';
import { openDatabase } from './database.js';
import { createDelivery } from './mail.js';
import { createMailbox } from './mailbox.js';

const dev = process.argv.includes('--dev');
const dist = resolve('dist');
if (!dev && !existsSync(resolve(dist, 'index.html'))) {
  console.error('Run npm run build before starting the production server. For development, run npm run dev.');
  process.exit(1);
}

const port = Number(process.env.PORT ?? 4317);
const host = process.env.HOST ?? '127.0.0.1';
const local = ['127.0.0.1', 'localhost', '::1'].includes(host);
const secureCookie = process.env.COOKIE_SECURE === 'true';
const setupToken = process.env.WORKSPACE_SETUP_TOKEN;
if (!local && (!secureCookie || !setupToken || setupToken.length < 16)) {
  throw new Error('A non-loopback workspace requires HTTPS, COOKIE_SECURE=true, and a WORKSPACE_SETUP_TOKEN of at least 16 characters.');
}
const dbPath = process.env.DB_PATH ?? resolve('var/founderrelay.sqlite');
const db = openDatabase(dbPath);
const delivery = createDelivery(process.env);
const mailbox = createMailbox(db, delivery, process.env.MAILBOX_KEY_PATH ?? `${dbPath}.mailbox-key`);
const app = createApp(db, delivery, {secureCookie, setupToken}, mailbox);

if (dev) {
  const {createServer} = await import('vite');
  const vite = await createServer({server: {middlewareMode: true}, appType: 'spa'});
  app.use(vite.middlewares);
} else {
  app.use(express.static(dist));
  app.get(/.*/, (_req, res) => res.sendFile(resolve(dist, 'index.html')));
}

const server = app.listen(port, host, () => console.log(`Lay is ready at http://${host}:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => { db.close(); process.exit(0); }));
}
