import { createClient } from '@libsql/client/web';
import { createApp, createReviewerApp } from '../server/app.js';
import { directoryEmployers, directoryMetadata, initializeRemoteDatabase } from '../server/database.js';
import { createDelivery } from '../server/mail.js';
import { createMailbox } from '../server/mailbox.js';
import { remoteStore } from '../server/sql-store.js';

function apiPath(req) {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/api/backend') return url.pathname;
  const path = url.searchParams.get('__lay_path');
  if (!path || !/^[a-z0-9/-]+$/i.test(path)) return '';
  return `/api/${path}`;
}

async function hostedApp(env, connect) {
  const url = env.TURSO_DATABASE_URL?.replace(/^libsql:/, 'https:');
  if (!url?.startsWith('https://') || !env.TURSO_AUTH_TOKEN || (env.WORKSPACE_SETUP_TOKEN?.length ?? 0) < 16) {
    throw new Error('Set TURSO_DATABASE_URL, TURSO_AUTH_TOKEN and a WORKSPACE_SETUP_TOKEN of at least 16 characters.');
  }
  const key = env.MAILBOX_KEY_BASE64 ? Buffer.from(env.MAILBOX_KEY_BASE64, 'base64') : null;
  if (key && key.length !== 32) throw new Error('MAILBOX_KEY_BASE64 must decode to 32 bytes.');
  const delivery = createDelivery(env);
  const client = connect({url, authToken: env.TURSO_AUTH_TOKEN});
  try {
    await initializeRemoteDatabase(client);
    const db = remoteStore(client);
    const mailbox = key ? createMailbox(db, delivery, key) : undefined;
    return createApp(db, delivery, {secureCookie: true, setupToken: env.WORKSPACE_SETUP_TOKEN}, mailbox);
  } catch (error) {
    client.close();
    throw error;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'});
  res.end(JSON.stringify(body));
}

export function createHostedHandler(env, connect = createClient) {
  let appPromise;
  const reviewerApp = createReviewerApp(directoryEmployers);
  return async (req, res) => {
    const path = apiPath(req);
    if (!path.startsWith('/api/')) return sendJson(res, 404, {error: 'API endpoint not found.'});
    if (path === '/api/directory' && ['GET', 'HEAD'].includes(req.method)) return sendJson(res, 200, directoryMetadata());

    const configured = env.TURSO_DATABASE_URL && env.TURSO_AUTH_TOKEN && (env.WORKSPACE_SETUP_TOKEN?.length ?? 0) >= 16;
    const useBrowser = env.LAY_WORKSPACE_MODE === 'browser' || !configured;
    const app = useBrowser ? reviewerApp : await (appPromise ??= hostedApp(env, connect).catch(error => {
      console.error('Lay is using browser storage because the hosted database could not initialize:', error.code ?? error.name);
      return reviewerApp;
    }));
    req.url = path;
    return app(req, res);
  };
}

export default createHostedHandler(process.env);
