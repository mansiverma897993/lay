import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { emptyProfile } from './matching.js';

const directory = JSON.parse(readFileSync(new URL('../data/startups.json', import.meta.url), 'utf8'));

export const schema = `
  CREATE TABLE IF NOT EXISTS account (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    salt TEXT NOT NULL,
    password_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES account(id),
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS connected_mailbox (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    email TEXT NOT NULL,
    encrypted_password BLOB NOT NULL
  );
  CREATE TABLE IF NOT EXISTS profile (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    data TEXT NOT NULL CHECK (json_valid(data)),
    updated_at TEXT
  );
  CREATE TABLE IF NOT EXISTS companies (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL CHECK (json_valid(data))
  );
  CREATE TABLE IF NOT EXISTS founders (
    id TEXT PRIMARY KEY,
    company_id TEXT NOT NULL REFERENCES companies(id),
    data TEXT NOT NULL CHECK (json_valid(data))
  );
  CREATE TABLE IF NOT EXISTS saved_founders (
    founder_id TEXT PRIMARY KEY REFERENCES founders(id)
  );
  CREATE TABLE IF NOT EXISTS drafts (
    id INTEGER PRIMARY KEY,
    founder_id TEXT NOT NULL UNIQUE REFERENCES founders(id),
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    evidence TEXT NOT NULL CHECK (json_valid(evidence)),
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'sending', 'captured', 'sent', 'replied', 'meeting', 'closed')),
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    sent_at TEXT
  );
  CREATE TABLE IF NOT EXISTS deliveries (
    draft_id INTEGER PRIMARY KEY REFERENCES drafts(id),
    mode TEXT NOT NULL CHECK (mode IN ('capture', 'smtp')),
    recipient TEXT NOT NULL,
    subject TEXT NOT NULL,
    body TEXT NOT NULL,
    message_id TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY,
    draft_id INTEGER NOT NULL REFERENCES drafts(id),
    event TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS activity_draft_id ON activity(draft_id, id DESC);
`;

function seedLocal(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function directoryMetadata() {
  return {companies: directory.map(({id, company, sector, source}) => ({id, name: company, sector, source})), founderCount: directory.reduce((count, company) => count + company.founders.length, 0)};
}

export function directoryEmployers() {
  return [...new Set(directory.flatMap(company => company.founders.flatMap(founder => founder.companies)))];
}

function seedStatements() {
  const statements = [];
  for (const {founders, ...startup} of directory) {
    statements.push({sql: 'INSERT INTO companies (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data=excluded.data', args: [startup.id, JSON.stringify(startup)]});
    for (const founder of founders) statements.push({sql: 'INSERT INTO founders (id, company_id, data) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET company_id=excluded.company_id, data=excluded.data', args: [founder.id, startup.id, JSON.stringify(founder)]});
  }
  const blank = JSON.stringify(emptyProfile);
  statements.push({sql: 'INSERT OR IGNORE INTO profile (id, data) VALUES (1, ?)', args: [blank]});
  statements.push({sql: "UPDATE profile SET data=?, updated_at=NULL WHERE id=1 AND json_extract(data,'$.source')='Demo profile'", args: [blank]});
  return statements;
}

export async function initializeRemoteDatabase(client) {
  const ddl = schema.split(';').map(sql => sql.trim()).filter(Boolean);
  await client.batch([...ddl, ...seedStatements()], 'write');
}

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), {recursive: true});
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000');
  db.exec(schema);
  seedLocal(db, () => {
    for (const {sql, args} of seedStatements()) db.prepare(sql).run(...args);
  });
  return db;
}

export async function getProfile(db) {
  const row = await db.one('SELECT data, updated_at FROM profile WHERE id = 1');
  const data = JSON.parse(row.data);
  return {...emptyProfile, ...data, links: {...emptyProfile.links, ...data.links}, updatedAt: row.updated_at};
}

export async function getFounders(db) {
  const rows = await db.all(`
    SELECT f.data AS founder, c.data AS company, s.founder_id IS NOT NULL AS saved
    FROM founders f JOIN companies c ON c.id=f.company_id
    LEFT JOIN saved_founders s ON f.id=s.founder_id
  `);
  return rows.map(row => {
    const {id: companyId, source: companySource, ...company} = JSON.parse(row.company);
    const {source: founderSource, ...founder} = JSON.parse(row.founder);
    return {...company, ...founder, companyId, companySource, founderSource, saved: Boolean(row.saved)};
  });
}

function draftRow(row) {
  return {...row, evidence: JSON.parse(row.evidence)};
}

export async function getDrafts(db) {
  const rows = await db.all(`
    SELECT d.*, m.mode AS delivery_mode
    FROM drafts d LEFT JOIN deliveries m ON d.id=m.draft_id
    ORDER BY d.updated_at DESC, d.id DESC
  `);
  return rows.map(draftRow);
}

export function logActivity(db, id, event, time = new Date().toISOString()) {
  return db.run('INSERT INTO activity (draft_id, event, created_at) VALUES (?, ?, ?)', id, event, time);
}
