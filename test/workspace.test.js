import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createClient } from '@libsql/client';
import { createHostedHandler } from '../api/backend.js';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/database.js';
import { createDelivery } from '../server/mail.js';
import { createMailbox } from '../server/mailbox.js';
import { requestBrowserWorkspace } from '../src/browser-workspace.js';

const credentials = {name: 'Workspace Owner', email: 'owner@example.test', password: 'private-test-password'};

test('Vercel without database credentials offers guest access and stateless CV import', async t => {
  const handler = createHostedHandler({}, () => assert.fail('Guest mode should not connect to a database'));
  const server = createServer(handler).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = `http://127.0.0.1:${server.address().port}/api/backend?__lay_path=`;
  const health = await fetch(origin + 'health');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), {ok: true, storage: 'browser'});
  assert.deepEqual(await (await fetch(origin + 'session')).json(), {storage: 'browser'});
  const resume = await fetch(origin + 'profile/extract', {
    method: 'POST', headers: {'X-Relay-Request': '1', 'Content-Type': 'application/pdf'},
    body: pdfFixture([credentials.name, 'SKILLS', 'Python, SQL, JavaScript']),
  });
  assert.equal(resume.status, 200);
  assert.equal((await resume.json()).facts.name, credentials.name);
  assert.equal((await fetch(origin + 'workspace')).status, 404);
});

test('browser workspaces isolate visitors and retain drafts, capture receipts and outcomes', () => {
  function browser() {
    const values = new Map();
    const storage = {getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value)};
    return (path, method = 'GET', body) => requestBrowserWorkspace(path, method, body, storage);
  }
  const review = browser();
  assert.equal(review('/session').account, null);
  assert.equal(review('/session', 'POST').account.guest, true);
  const profile = {name: credentials.name, education: [], companies: [], skills: ['Python'], interests: []};
  assert.equal(review('/profile', 'PUT', profile).profile.name, credentials.name);
  assert.equal(review('/founders/rushabh-mehta/saved', 'PUT', {saved: true}).founders.find(person => person.id === 'rushabh-mehta').saved, true);
  const created = review('/founders/rushabh-mehta/draft', 'POST');
  const id = created.draftId;
  const path = `/drafts/${id}`;
  const draft = created.drafts[0];
  assert.equal(draft.id, id);
  assert.match(draft.subject, /Frappe/);
  const edited = review(path, 'PATCH', {subject: 'Python work and Frappe', body: draft.body, updatedAt: draft.updated_at}).drafts[0];
  assert.throws(() => review(path, 'PATCH', {subject: draft.subject, body: draft.body, updatedAt: draft.updated_at}), {status: 409});
  const receipt = review(`${path}/send`, 'POST', {confirmed: true, updatedAt: edited.updated_at});
  assert.equal(receipt.drafts[0].status, 'captured');
  assert.throws(() => review(`${path}/send`, 'POST', {confirmed: true, updatedAt: edited.updated_at}), {status: 409});
  review(`${path}/outcome`, 'PATCH', {status: 'replied', note: 'Follow-up recorded'});
  assert.equal(review('/session', 'DELETE').account, null);
  review('/session', 'POST');
  assert.equal(review('/workspace').drafts[0].note, 'Follow-up recorded');
  assert.equal(review(`${path}/activity`).delivery.mode, 'capture');
  const another = browser();
  another('/session', 'POST');
  assert.equal(another('/workspace').profile.name, '');
  assert.deepEqual(another('/workspace').drafts, []);
});

test('the Vercel entry point routes requests and persists capture delivery through the libSQL store', async t => {
  const client = createClient({url: ':memory:'});
  const setupToken = 'test-workspace-setup-code';
  const env = {TURSO_DATABASE_URL: 'libsql://workspace.example.test', TURSO_AUTH_TOKEN: 'test-token', WORKSPACE_SETUP_TOKEN: setupToken};
  let handler = createHostedHandler(env, () => client);
  const server = createServer((req, res) => handler(req, res)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {await new Promise(resolve => server.close(resolve)); client.close();});
  const origin = `http://127.0.0.1:${server.address().port}`;
  let cookie;
  async function request(route, method = 'GET', data, type = 'application/json') {
    const response = await fetch(`${origin}/api/backend?__lay_path=${encodeURIComponent(route)}`, {
      method, headers: {'X-Relay-Request': '1', 'Content-Type': type, ...(cookie ? {Cookie: cookie} : {})},
      body: data === undefined ? undefined : type === 'application/json' ? JSON.stringify(data) : data,
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) { assert.match(setCookie, /; Secure/); cookie = setCookie.split(';')[0]; }
    const result = await response.json();
    assert.equal(response.status, 200, JSON.stringify(result));
    return result;
  }
  assert.equal((await request('directory')).founderCount, 15);
  assert.equal((await request('health')).ok, true);
  assert.equal((await request('session')).setupProtected, true);
  await request('account', 'POST', {...credentials, setupToken});
  const resume = pdfFixture([credentials.name, 'SKILLS', 'Python, SQL, JavaScript']);
  assert.equal((await request('profile/extract', 'POST', resume, 'application/pdf')).facts.name, credentials.name);
  await request('profile', 'PUT', {name: credentials.name, education: [], companies: [], skills: ['Python'], interests: []});
  const draft = (await request('founders/rushabh-mehta/draft', 'POST', {})).drafts[0];
  const sent = await request(`drafts/${draft.id}/send`, 'POST', {confirmed: true, updatedAt: draft.updated_at});
  assert.equal(sent.drafts[0].status, 'captured');
  handler = createHostedHandler(env, () => client);
  assert.equal((await request('workspace')).drafts[0].status, 'captured');
});

async function setup(t, path = ':memory:', delivery = createDelivery({}), register = true, makeMailbox) {
  const db = openDatabase(path);
  const server = createApp(db, delivery, undefined, makeMailbox?.(db, delivery)).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => {await new Promise(resolve => server.close(resolve)); db.close();});
  let cookie = '';
  async function request(path, method = 'GET', data, type = 'application/json') {
    const response = await fetch(base + path, {
      method, headers: {'X-Relay-Request': '1', 'Content-Type': type, ...(cookie ? {Cookie: cookie} : {})},
      body: data === undefined ? undefined : type === 'application/json' ? JSON.stringify(data) : data,
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return {status: response.status, data: await response.json(), setCookie};
  }
  if (register) assert.equal((await request('/account', 'POST', credentials)).status, 200);
  return {request, base};
}

test('starts with a private empty workspace and revokes the account session on sign-out', async t => {
  const {request, base} = await setup(t, ':memory:', createDelivery({}), false);
  assert.equal((await request('/session')).data.needsSetup, true);
  assert.equal((await request('/workspace')).status, 401);
  assert.equal((await request('/directory')).data.companies.length, 12);
  const account = await request('/account', 'POST', credentials);
  assert.equal(account.status, 200);
  assert.match(account.setCookie, /HttpOnly; SameSite=Lax/);
  assert.equal(account.data.account.email, credentials.email);
  const workspace = (await request('/workspace')).data;
  assert.equal(workspace.profile.name, '');
  assert.equal(workspace.profile.updatedAt, null);
  assert.deepEqual(workspace.drafts, []);
  assert.equal((await request('/founders/abhinav-asthana/draft', 'POST', {})).status, 409);
  assert.equal((await request('/account', 'POST', credentials)).status, 409);
  assert.equal((await request('/session', 'DELETE')).data.account, null);
  const obsoleteCookie = account.setCookie.split(';')[0];
  assert.equal((await fetch(`${base}/workspace`, {headers: {Cookie: obsoleteCookie}})).status, 401);
  assert.equal((await request('/session', 'POST', {...credentials, password: 'wrong-password'})).status, 401);
  assert.equal((await request('/session', 'POST', credentials)).status, 200);
  assert.equal((await request('/workspace')).status, 200);
});

function pdfFixture(lines, links = []) {
  const content = `BT /F1 13 Tf 55 745 Td\n${lines.map((line, index) => `${index ? '0 -20 Td ' : ''}(${line}) Tj`).join('\n')}\nET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R /Annots [${links.map((_, index) => `${index + 6} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>', `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  for (const {line, url} of links) {
    const y = 745 - line * 20;
    objects.push(`<< /Type /Annot /Subtype /Link /Rect [55 ${y - 3} 220 ${y + 15}] /A << /S /URI /URI (${url}) >> >>`);
  }
  let file = '%PDF-1.4\n';
  const offsets = objects.map((object, i) => {const offset = file.length; file += `${i + 1} 0 obj\n${object}\nendobj\n`; return offset;});
  const start = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`;
  return Buffer.from(file);
}

test('profile import, real founder match, saved edit, captured test, and persisted follow-up', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'lay-test-'));
  const path = join(temp, 'workspace.sqlite');
  const dbSetup = await setup(t, path);
  t.after(() => rm(temp, {recursive: true, force: true}));
  const {request, base} = dbSetup;
  const initial = (await request('/workspace')).data;
  assert.equal(initial.founders.length, 15);
  assert.equal(new Set(initial.founders.map(founder => founder.companyId)).size, 12);
  const cv = 'Priya Sharma\nEDUCATION\nBITS Pilani\nEXPERIENCE\nYahoo\nTECHNICAL SKILLS\nAPI design, React, Python\nINTERESTS\nDeveloper tools';
  const extract = await request('/profile/extract', 'POST', cv, 'text/plain');
  assert.deepEqual(extract.data.facts, {name: 'Priya Sharma', education: ['BITS Pilani'], companies: ['Yahoo'], skills: ['API design', 'React', 'Python'], interests: ['Developer tools'], projects: [], links: {}});
  const saved = await request('/profile', 'PUT', {...extract.data.facts, location: 'Bangalore', source: 'CV + manual review'});
  assert.equal(saved.status, 200);
  const founder = saved.data.founders[0];
  assert.equal(founder.id, 'abhinav-asthana');
  assert.equal(founder.score, 58);
  assert.equal((await request(`/founders/${founder.id}/saved`, 'PUT', {saved: true})).data.founders[0].saved, true);
  const create = await request(`/founders/${founder.id}/draft`, 'POST', {});
  const id = create.data.draftId;
  assert.match(create.data.drafts[0].body, /connection to BITS Pilani/);
  assert.equal((await request(`/founders/${founder.id}/draft`, 'POST', {})).data.draftId, id);
  const edit = await request(`/drafts/${id}`, 'PATCH', {subject: 'Test subject', body: 'Test body', updatedAt: create.data.drafts[0].updated_at});
  assert.equal(edit.status, 200);
  assert.equal((await request(`/drafts/${id}`, 'PATCH', {subject: 'Stale subject', body: 'Stale body', updatedAt: create.data.drafts[0].updated_at})).status, 409);
  assert.equal((await request(`/drafts/${id}/send`, 'POST', {})).status, 400);
  const approved = {confirmed: true, updatedAt: edit.data.drafts[0].updated_at, recipient: 'ignored@example.com'};
  const competing = await Promise.all([request(`/drafts/${id}/send`, 'POST', approved), request(`/drafts/${id}/send`, 'POST', approved)]);
  assert.deepEqual(competing.map(result => result.status).sort(), [200, 409]);
  const history = await request(`/drafts/${id}/activity`);
  assert.equal(history.data.delivery.recipient, 'test@lay.invalid');
  assert.equal(history.data.events.filter(event => event.event === 'Test message captured').length, 1);
  const outcome = await request(`/drafts/${id}/outcome`, 'PATCH', {status: 'meeting', note: 'Recorded a demo meeting.'});
  assert.equal(outcome.data.drafts[0].status, 'meeting');
  const reopened = openDatabase(path);
  try {
    assert.equal(reopened.prepare('SELECT status FROM drafts WHERE id = ?').get(id).status, 'meeting');
    assert.equal(reopened.prepare('SELECT body FROM deliveries WHERE draft_id = ?').get(id).body, 'Test body');
  } finally { reopened.close(); }
  assert.equal((await fetch(`${base}/profile`, {method: 'PUT'})).status, 403);
});

test('extracts projects and hidden profile hyperlinks from a PDF for role-aware email drafts', async t => {
  const {request} = await setup(t);
  const pdf = pdfFixture([
    'Priya Sharma', 'LinkedIn', 'Portfolio', 'EDUCATION', 'BITS Pilani', 'SKILLS', 'React, Python', 'INTERESTS', 'Open source',
    'SELECTED PROJECTS', 'Backend Catalog | Python, SQL, Docker', '- Built a Python API with SQL indexes and added Docker-based integration tests.',
    'Frontend Dashboard | React, TypeScript, Tailwind CSS', '- Designed an accessible React dashboard with reusable TypeScript components.',
    'Field Notes App | Flutter', '- Built a Flutter app for collecting observations offline.', 'github.com/workspace-reviewer', 'twitter.com/workspace_test',
  ], [
    {line: 1, url: 'https://www.linkedin.com/in/workspace-reviewer/?trk=cv'},
    {line: 2, url: 'https://work.example.test/portfolio'},
  ]);
  const result = await request('/profile/extract', 'POST', pdf, 'application/pdf');
  assert.equal(result.status, 200, JSON.stringify(result.data));
  const facts = result.data.facts;
  assert.deepEqual(facts.education, ['BITS Pilani']);
  assert.deepEqual(facts.skills, ['React', 'Python']);
  assert.deepEqual(facts.interests, ['Open source']);
  assert.deepEqual(facts.projects.map(project => project.title), ['Backend Catalog', 'Frontend Dashboard', 'Field Notes App']);
  assert.match(facts.projects[0].summary, /SQL indexes/);
  assert.deepEqual(facts.links, {
    linkedin: 'https://www.linkedin.com/in/workspace-reviewer', github: 'https://github.com/workspace-reviewer',
    x: 'https://x.com/workspace_test', portfolio: 'https://work.example.test/portfolio',
  });
  const profile = {...facts, targetRole: 'Backend Engineer', source: 'CV + manual review'};
  assert.equal((await request('/profile', 'PUT', {...profile, links: {...facts.links, github: 'https://github.com.example.test/other'}})).status, 400);
  assert.equal((await request('/profile', 'PUT', profile)).status, 200);
  const first = (await request('/founders/rushabh-mehta/draft', 'POST', {})).data.drafts[0];
  assert.equal(first.subject, 'Interested in Backend Engineer opportunities at Frappe');
  assert.equal(first.evidence.projects[0].title, 'Backend Catalog');
  assert.ok(first.body.trim().split(/\s+/).length >= 110);
  assert.doesNotMatch(first.body, /Field Notes App/);
  for (const url of Object.values(facts.links)) assert.ok(first.body.includes(url));
  const regenerated = (await request('/founders/rushabh-mehta/draft', 'POST', {regenerate: true, targetRole: 'Frontend Engineer', updatedAt: first.updated_at})).data.drafts[0];
  assert.equal(regenerated.id, first.id);
  assert.equal(regenerated.subject, 'Interested in Frontend Engineer opportunities at Frappe');
  assert.equal(regenerated.evidence.projects[0].title, 'Frontend Dashboard');
  assert.equal((await request('/profile/extract', 'POST', 'invalid', 'application/pdf')).status, 422);
});

test('verifies a Gmail connection, encrypts it for restart, and disconnects to local capture', async t => {
  const temp = await mkdtemp(join(tmpdir(), 'lay-mailbox-'));
  const path = join(temp, 'workspace.sqlite');
  const key = join(temp, 'mailbox.key');
  const appPassword = 'abcd1234efgh5678';
  const received = [];
  function mockGmail(email, password) {
    assert.equal(password, appPassword);
    return {mode: 'smtp', recipient: email, async verify() {}, async send(message) { received.push({email, message}); return 'mock-mail'; }};
  }
  const {request} = await setup(t, path, createDelivery({}), true, (db, fallback) => createMailbox(db, fallback, key, mockGmail));
  t.after(() => rm(temp, {recursive: true, force: true}));
  assert.equal((await request('/mailbox', 'PUT', {email: 'me@example.com', password: 'short'})).status, 400);
  const connected = await request('/mailbox', 'PUT', {email: 'me@example.com', password: 'abcd 1234 efgh 5678'});
  assert.equal(connected.status, 200);
  assert.equal(connected.data.delivery.provider, 'gmail');
  assert.equal(connected.data.delivery.recipient, 'me@example.com');
  assert.ok(!JSON.stringify(connected.data).includes(appPassword));
  const reopened = openDatabase(path);
  try {
    const saved = reopened.prepare('SELECT encrypted_password FROM connected_mailbox').get();
    assert.ok(!Buffer.from(saved.encrypted_password).includes(Buffer.from(appPassword)));
    assert.equal((await createMailbox(reopened, createDelivery({}), key, mockGmail).getState()).delivery.recipient, 'me@example.com');
  } finally { reopened.close(); }
  await request('/profile', 'PUT', {name: credentials.name, education: [], companies: [], skills: [], interests: []});
  const draft = (await request('/founders/rushabh-mehta/draft', 'POST', {})).data.drafts[0];
  const confirmation = {confirmed: true, updatedAt: draft.updated_at, deliveryMode: 'smtp', deliveryRecipient: 'me@example.com'};
  assert.equal((await request(`/drafts/${draft.id}/send`, 'POST', {...confirmation, deliveryRecipient: 'someone@example.com'})).status, 409);
  assert.equal((await request(`/drafts/${draft.id}/send`, 'POST', confirmation)).status, 200);
  assert.deepEqual(received.map(item => item.email), ['me@example.com']);
  assert.equal((await request('/mailbox', 'DELETE')).data.delivery.mode, 'capture');
});

test('SMTP can send only to the configured test inbox', async t => {
  const commands = [];
  const smtp = net.createServer(socket => {
    socket.setEncoding('utf8');
    socket.write('220 localhost Lay test SMTP\r\n');
    let buffer = '';
    let readingMessage = false;
    socket.on('data', chunk => {
      buffer += chunk;
      for (let end = buffer.indexOf('\r\n'); end >= 0; end = buffer.indexOf('\r\n')) {
        const line = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        commands.push(line);
        if (readingMessage) {
          if (line === '.') {readingMessage = false; socket.write('250 Accepted\r\n');}
        } else if (/^(EHLO|HELO|MAIL FROM:|RCPT TO:)/i.test(line)) socket.write('250 localhost\r\n');
        else if (line === 'DATA') {readingMessage = true; socket.write('354 End with dot\r\n');}
        else if (line === 'QUIT') {socket.end('221 Bye\r\n');}
        else socket.write('502 Command not supported\r\n');
      }
    });
  }).listen(0, '127.0.0.1');
  await once(smtp, 'listening');
  t.after(() => new Promise(resolve => smtp.close(resolve)));
  const delivery = createDelivery({SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.address().port), SMTP_FROM: 'sender@example.com', TEST_RECIPIENT: 'self@example.com'});
  const {request} = await setup(t, ':memory:', delivery);
  assert.equal((await request('/profile', 'PUT', {name: credentials.name, education: [], companies: [], skills: [], interests: []})).status, 200);
  const generated = (await request('/founders/abhinav-asthana/draft', 'POST', {})).data.drafts[0];
  const draft = (await request(`/drafts/${generated.id}`, 'PATCH', {subject: 'Loopback test', body: generated.body, updatedAt: generated.updated_at})).data.drafts[0];
  const sent = await request(`/drafts/${draft.id}/send`, 'POST', {confirmed: true, updatedAt: draft.updated_at, recipient: 'founder@example.com'});
  assert.equal(sent.status, 200, JSON.stringify(sent.data));
  assert.equal(sent.data.drafts[0].status, 'sent');
  assert.deepEqual(commands.filter(line => /^RCPT TO:/i.test(line)), ['RCPT TO:<self@example.com>']);
  assert.ok(commands.some(line => line.startsWith('Subject: [Lay test]')));
});
