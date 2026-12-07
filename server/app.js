import express from 'express';
import { mountAuth } from './auth.js';
import { directoryMetadata, getDrafts, getFounders, getProfile, logActivity } from './database.js';
import { draftEmail, normalize, rank } from './matching.js';
import { extractFacts, parseResume } from './resume.js';
import { projectLink, socialLink } from './profile-links.js';
import { emailAddress } from './mail.js';
import { asStore } from './sql-store.js';

const now = () => new Date().toISOString();

class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function plain(value, max, label, required = false, oneLine = true) {
  if (value === undefined && !required) return '';
  if (typeof value !== 'string' || value.length > max || (oneLine && /[\r\n]/.test(value)) || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value) || (required && !value.trim())) {
    throw new ApiError(400, `Enter a valid ${label} of ${max} characters or fewer.`);
  }
  return value.trim();
}

function list(value, label) {
  if (!Array.isArray(value) || value.length > 14) throw new ApiError(400, `Enter up to 14 ${label}.`);
  const unique = new Map();
  for (const item of value) {
    const term = plain(item, 100, label, true);
    if (!unique.has(normalize(term))) unique.set(normalize(term), term);
  }
  return [...unique.values()];
}

function saveLinks(input) {
  const platforms = {linkedin: 'LinkedIn', github: 'GitHub', x: 'X', portfolio: 'Portfolio'};
  return Object.fromEntries(Object.entries(platforms).map(([key, label]) => {
    const value = plain(input?.[key], 400, `${label} profile URL`);
    if (!value) return [key, ''];
    if (key === 'portfolio') {
      const url = projectLink(value);
      if (!url) throw new ApiError(400, 'Enter a public URL for your portfolio.');
      return [key, url];
    }
    const match = socialLink(value);
    if (match?.provider !== key) throw new ApiError(400, `Enter a public ${label} profile URL.`);
    return [key, match.url];
  }));
}

function saveProjects(input) {
  if (!Array.isArray(input) || input.length > 8) throw new ApiError(400, 'Enter up to eight projects.');
  return input.map(project => {
    const link = plain(project?.url, 400, 'project URL');
    const url = link ? projectLink(link) : '';
    if (link && !url) throw new ApiError(400, 'Enter a public web URL for the project.');
    return {
      title: plain(project?.title, 100, 'project title', true),
      summary: plain(project?.summary, 500, 'project description', false, false),
      skills: list(project?.skills ?? [], 'project skills'),
      url,
    };
  });
}

export function createApp(database, defaultDelivery, authOptions, mailbox) {
  const db = asStore(database);
  const app = express();
  const mailState = () => mailbox ? mailbox.getState() : {delivery: defaultDelivery, info: {provider: defaultDelivery.mode === 'smtp' ? 'configured-smtp' : null, connectable: false}};
  async function snapshot() {
    const [profile, founders, drafts, {delivery, info}] = await Promise.all([getProfile(db), getFounders(db), getDrafts(db), mailState()]);
    return {profile, founders: rank(profile, founders), drafts, delivery: {mode: delivery.mode, recipient: delivery.recipient, ...info}};
  }
  app.disable('x-powered-by');
  app.use('/api', (req, res, next) => {
    res.set({'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'});
    if (req.method !== 'GET' && req.method !== 'HEAD' && (req.get('X-Relay-Request') !== '1' || req.get('Sec-Fetch-Site') === 'cross-site')) {
      return next(new ApiError(403, 'Open the Lay workspace to make changes.'));
    }
    next();
  });
  app.use('/api', express.json({limit: '40kb'}));

  app.get('/api/health', async (_req, res) => res.json({ok: (await db.one('SELECT 1 AS ok')).ok === 1}));
  app.get('/api/directory', (_req, res) => res.json(directoryMetadata()));
  mountAuth(app, db, authOptions);

  async function findFounder(id, profile) {
    const founder = rank(profile, await getFounders(db)).find(item => item.id === id);
    if (!founder) throw new ApiError(404, 'Founder not found.');
    return founder;
  }

  async function findDraft(id) {
    const draft = (await getDrafts(db)).find(item => String(item.id) === id);
    if (!draft) throw new ApiError(404, 'Draft not found.');
    return draft;
  }

  app.get('/api/workspace', async (_req, res) => res.json(await snapshot()));

  app.put('/api/mailbox', async (req, res) => {
    if (!mailbox) throw new ApiError(409, 'Mailbox setup is unavailable in this workspace.');
    if (mailbox.connecting) throw new ApiError(409, 'The mailbox connection is already being checked.');
    const email = plain(req.body?.email, 254, 'Gmail address', true).toLowerCase();
    const password = plain(req.body?.password, 32, 'Gmail app password', true).replace(/ /g, '');
    if (!emailAddress.test(email) || !/^[a-z0-9]{16}$/i.test(password)) throw new ApiError(400, 'Enter your Gmail address and the 16-character Google app password.');
    try { await mailbox.connect(email, password); }
    catch (error) {
      if (error.code === 'EAUTH') throw new ApiError(422, 'Gmail rejected the credentials. Check the address and app password.');
      throw new ApiError(502, 'Unable to connect to Gmail. Check your connection and try again.');
    }
    res.json(await snapshot());
  });

  app.delete('/api/mailbox', async (_req, res) => {
    if (!mailbox) throw new ApiError(409, 'Mailbox setup is unavailable in this workspace.');
    if (mailbox.connecting) throw new ApiError(409, 'Wait for the connection check to finish.');
    await mailbox.disconnect();
    res.json(await snapshot());
  });

  app.put('/api/profile', async (req, res) => {
    const input = req.body ?? {};
    const previous = await getProfile(db);
    const profile = {
      name: plain(input.name, 80, 'name', true), headline: plain(input.headline, 100, 'headline'),
      location: plain(input.location, 75, 'city'), goal: plain(input.goal, 150, 'outreach goal'),
      bio: plain(input.bio, 700, 'background', false, false),
      education: list(input.education, 'schools'), companies: list(input.companies, 'past employers'),
      skills: list(input.skills, 'skills'), interests: list(input.interests, 'interests'),
      targetRole: plain(input.targetRole ?? previous.targetRole, 100, 'target role'),
      projects: saveProjects(input.projects ?? previous.projects), links: saveLinks(input.links ?? previous.links),
      source: input.source === 'CV + manual review' ? input.source : 'Manual profile',
    };
    await db.run('UPDATE profile SET data = ?, updated_at = ? WHERE id = 1', JSON.stringify(profile), now());
    res.json(await snapshot());
  });

  app.post('/api/profile/extract', express.raw({type: ['application/pdf', 'text/plain'], limit: '4mb'}), async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new ApiError(400, 'Upload a PDF or plain text CV up to 4 MB.');
    let parsed;
    try { parsed = await parseResume(req.body, req.is('text/plain') ? 'text/plain' : 'application/pdf'); }
    catch (error) { throw new ApiError(422, /12 pages/.test(error.message) ? error.message : 'This PDF could not be read. Try a text-based PDF or a plain text CV.'); }
    if (parsed.text.trim().length < 20) throw new ApiError(422, 'There is too little selectable text in this file. Add your profile manually or try a text-based CV.');
    const employers = [...new Set((await getFounders(db)).flatMap(person => person.companies))];
    res.json({facts: extractFacts(parsed.text, employers, parsed.links)});
  });

  app.put('/api/founders/:id/saved', async (req, res) => {
    const founder = await findFounder(req.params.id, await getProfile(db));
    if (typeof req.body?.saved !== 'boolean') throw new ApiError(400, 'Choose whether to save this founder.');
    if (req.body.saved) await db.run('INSERT OR IGNORE INTO saved_founders VALUES (?)', founder.id);
    else await db.run('DELETE FROM saved_founders WHERE founder_id = ?', founder.id);
    res.json(await snapshot());
  });

  app.post('/api/founders/:id/draft', async (req, res) => {
    const profile = await getProfile(db);
    const founder = await findFounder(req.params.id, profile);
    if (!profile.updatedAt || !profile.name) throw new ApiError(409, 'Save your profile before creating an email draft.');
    const targetRole = plain(req.body?.targetRole, 100, 'target role') || profile.targetRole;
    const email = draftEmail(profile, founder, targetRole);
    const time = now();
    const id = await db.transaction(async tx => {
      const existing = await tx.one('SELECT id, status, updated_at FROM drafts WHERE founder_id=?', founder.id);
      if (existing) {
        if (req.body?.regenerate === true) {
          if (existing.status !== 'draft') throw new ApiError(409, 'A dispatched draft is read-only.');
          if (req.body.updatedAt && req.body.updatedAt !== existing.updated_at) throw new ApiError(409, 'This draft changed elsewhere. Reopen it to get the latest version.');
          await tx.run('UPDATE drafts SET subject=?, body=?, evidence=?, updated_at=? WHERE id=?', email.subject, email.body, JSON.stringify(email.evidence), time, existing.id);
          await logActivity(tx, existing.id, 'Draft regenerated', time);
        }
        return existing.id;
      }
      const created = await tx.run('INSERT INTO drafts (founder_id, subject, body, evidence, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', founder.id, email.subject, email.body, JSON.stringify(email.evidence), time, time);
      await logActivity(tx, created.lastInsertRowid, 'Draft created', time);
      return created.lastInsertRowid;
    });
    res.json({...await snapshot(), draftId: id});
  });

  app.patch('/api/drafts/:id', async (req, res) => {
    const draft = await findDraft(req.params.id);
    const subject = plain(req.body?.subject, 160, 'subject', true);
    const body = plain(req.body?.body, 6000, 'email body', true, false);
    const time = now();
    await db.transaction(async tx => {
      const result = await tx.run("UPDATE drafts SET subject=?, body=?, updated_at=? WHERE id=? AND status='draft' AND updated_at=?", subject, body, time, draft.id, req.body?.updatedAt ?? '');
      if (!result.changes) throw new ApiError(409, 'This draft changed elsewhere. Reopen it to get the latest version.');
      await logActivity(tx, draft.id, 'Edits saved', time);
    });
    res.json(await snapshot());
  });

  app.post('/api/drafts/:id/send', async (req, res) => {
    const draft = await findDraft(req.params.id);
    if (req.body?.confirmed !== true) throw new ApiError(400, 'Review the draft and confirm the test send.');
    if (req.body.updatedAt !== draft.updated_at) throw new ApiError(409, 'Review the latest saved draft before sending.');
    const {delivery} = await mailState();
    if (req.body.deliveryMode !== undefined && (req.body.deliveryMode !== delivery.mode || req.body.deliveryRecipient !== delivery.recipient)) {
      throw new ApiError(409, 'Delivery settings changed. Review the test destination again.');
    }
    const started = now();
    const claim = await db.run("UPDATE drafts SET status='sending', updated_at=? WHERE id=? AND status='draft' AND updated_at=?", started, draft.id, draft.updated_at);
    if (!claim.changes) throw new ApiError(409, 'This draft has already been submitted for test delivery.');
    let messageId;
    try {
      messageId = await delivery.send(draft);
    } catch (error) {
      const rejected = ['EAUTH', 'EENVELOPE', 'ECONNECTION', 'EDNS'].includes(error.code) || Boolean(error.responseCode);
      await db.transaction(async tx => {
        if (rejected) await tx.run("UPDATE drafts SET status='draft', updated_at=? WHERE id=?", now(), draft.id);
        await logActivity(tx, draft.id, rejected ? 'SMTP test rejected' : 'SMTP test outcome unknown');
      });
      throw new ApiError(502, rejected ? 'The mail server rejected the test. Check SMTP settings, then reopen the draft.' : 'The mail server did not confirm delivery. Check your test inbox before retrying.');
    }
    const time = now();
    const captured = delivery.mode === 'capture';
    await db.transaction(async tx => {
      await tx.run('INSERT INTO deliveries (draft_id, mode, recipient, subject, body, message_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', draft.id, delivery.mode, delivery.recipient, draft.subject, draft.body, messageId ?? null, time);
      await tx.run('UPDATE drafts SET status=?, sent_at=?, updated_at=? WHERE id=?', captured ? 'captured' : 'sent', time, time, draft.id);
      await logActivity(tx, draft.id, captured ? 'Test message captured' : 'Test accepted by SMTP', time);
    });
    res.json(await snapshot());
  });

  app.get('/api/drafts/:id/activity', async (req, res) => {
    const draft = await findDraft(req.params.id);
    res.json({
      events: await db.all('SELECT id, event, created_at FROM activity WHERE draft_id=? ORDER BY id DESC', draft.id),
      delivery: await db.one('SELECT mode, recipient, created_at, message_id FROM deliveries WHERE draft_id=?', draft.id) ?? null,
    });
  });

  app.patch('/api/drafts/:id/outcome', async (req, res) => {
    const draft = await findDraft(req.params.id);
    const state = req.body?.status;
    const note = plain(req.body?.note, 1000, 'note', false, false);
    if (!['captured', 'sent', 'replied', 'meeting', 'closed'].includes(draft.status)) throw new ApiError(409, 'Send a test before recording an outcome.');
    if (!['replied', 'meeting', 'closed', draft.delivery_mode === 'capture' ? 'captured' : 'sent'].includes(state)) {
      throw new ApiError(400, 'Choose a valid outreach outcome.');
    }
    const time = now();
    await db.transaction(async tx => {
      await tx.run('UPDATE drafts SET status=?, note=?, updated_at=? WHERE id=?', state, note, time, draft.id);
      const titles = {replied: 'Reply recorded', meeting: 'Meeting recorded', closed: 'Outreach closed', captured: 'Reset to captured', sent: 'Reset to test sent'};
      await logActivity(tx, draft.id, draft.status === state ? 'Follow-up note updated' : titles[state], time);
    });
    res.json(await snapshot());
  });

  app.use('/api', (_req, res) => res.status(404).json({error: 'API endpoint not found.'}));
  app.use((error, req, res, next) => {
    if (!req.originalUrl.startsWith('/api/')) return next(error);
    const status = error.status && error.status >= 400 && error.status <= 599 ? error.status : 500;
    if (status === 500) console.error(error);
    const message = error instanceof ApiError ? error.message : status === 413 ? 'That upload is too large.' : status === 400 ? 'The request could not be read.' : 'Something went wrong. Please try again.';
    res.status(status).json({error: message});
  });
  return app;
}
