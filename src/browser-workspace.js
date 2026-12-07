import directory from '../data/startups.json' with {type: 'json'};
import { draftEmail, emptyProfile, rank } from '../server/matching.js';
import { ApiError, plain, validateProfile } from '../server/workspace-fields.js';

const storageKey = 'lay-reviewer-workspace-v1';
const guest = {name: 'Guest', email: 'Browser workspace', guest: true};
const delivery = {mode: 'capture', recipient: 'test@lay.invalid', provider: null, connectable: false};
const founders = directory.flatMap(({id: companyId, source: companySource, founders, ...company}) =>
  founders.map(({source: founderSource, ...founder}) => ({...company, ...founder, companyId, companySource, founderSource})));

function timestamp(previous) {
  return new Date(Math.max(Date.now(), (previous ? Date.parse(previous) : 0) + 1)).toISOString();
}

function readWorkspace(storage) {
  try {
    return JSON.parse(storage.getItem(storageKey)) ?? {open: false, profile: {...emptyProfile, updatedAt: null}, saved: [], drafts: []};
  } catch {
    throw new ApiError(500, 'Lay could not read this browser’s workspace storage. Check that site data is allowed.');
  }
}

function saveWorkspace(storage, workspace) {
  try { storage.setItem(storageKey, JSON.stringify(workspace)); }
  catch { throw new ApiError(507, 'Lay could not save in this browser. Check that site data is allowed and storage is available.'); }
}

function log(draft, event, time) {
  draft.events.unshift({id: crypto.randomUUID(), event, created_at: time});
  draft.events.length = Math.min(draft.events.length, 100);
}

function createOrRegenerate(workspace, founder, input) {
  const profile = workspace.profile;
  if (!profile.updatedAt) throw new ApiError(409, 'Save your profile before creating an email draft.');
  const draft = workspace.drafts.find(item => item.founder_id === founder.id);
  if (draft && input.regenerate !== true) return draft.id;
  if (draft && (draft.status !== 'draft' || input.updatedAt !== draft.updated_at)) {
    throw new ApiError(409, 'Only the latest unsent draft can be regenerated. Reopen it to get the latest version.');
  }
  const role = plain(input.targetRole, 100, 'target role') || profile.targetRole;
  const email = draftEmail(profile, founder, role);
  const time = timestamp(draft?.updated_at);
  if (draft) {
    Object.assign(draft, email, {updated_at: time});
    log(draft, 'Draft regenerated', time);
    return draft.id;
  }
  const created = {id: crypto.randomUUID(), founder_id: founder.id, ...email, status: 'draft', note: '', created_at: time, updated_at: time, sent_at: null, receipt: null, events: []};
  log(created, 'Draft created', time);
  workspace.drafts.push(created);
  return created.id;
}

function updateDraft(draft, action, input) {
  const time = timestamp(draft.updated_at);
  if (action === 'outcome') {
    const events = {replied: 'Reply recorded', meeting: 'Meeting recorded', closed: 'Outreach closed', captured: 'Reset to captured'};
    if (!draft.receipt) throw new ApiError(409, 'Send a test before recording an outcome.');
    if (!Object.hasOwn(events, input.status)) throw new ApiError(400, 'Choose a valid outreach outcome.');
    draft.note = plain(input.note, 1000, 'note', false, false);
    log(draft, draft.status === input.status ? 'Follow-up note updated' : events[input.status], time);
    draft.status = input.status;
  } else {
    if (draft.status !== 'draft' || draft.updated_at !== input.updatedAt) throw new ApiError(409, 'This draft changed elsewhere. Reopen it to get the latest version.');
    if (action === 'send') {
      if (input.confirmed !== true) throw new ApiError(400, 'Review the draft and confirm the test send.');
      draft.receipt = {mode: 'capture', recipient: delivery.recipient, created_at: time, message_id: null};
      draft.status = 'captured';
      draft.sent_at = time;
      log(draft, 'Test message captured', time);
    } else {
      draft.subject = plain(input.subject, 160, 'subject', true);
      draft.body = plain(input.body, 6000, 'email body', true, false);
      log(draft, 'Edits saved', time);
    }
  }
  draft.updated_at = time;
}

export function requestBrowserWorkspace(path, method, input = {}, storage = window.localStorage) {
  const workspace = readWorkspace(storage);
  if (path === '/session' && ['GET', 'POST', 'DELETE'].includes(method)) {
    if (method !== 'GET') {
      workspace.open = method === 'POST';
      saveWorkspace(storage, workspace);
    }
    return {storage: 'browser', account: workspace.open ? guest : null};
  }
  if (!workspace.open) throw new ApiError(401, 'Open the browser workspace to continue.');
  const {profile, saved, drafts} = workspace;
  const ranked = () => rank(workspace.profile, founders.map(founder => ({...founder, saved: workspace.saved.includes(founder.id)})));
  const snapshot = () => ({
    profile: workspace.profile, founders: ranked(), delivery,
    drafts: drafts.map(({events, receipt, ...draft}) => ({...draft, delivery_mode: receipt?.mode ?? null})).sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
  });
  if (path === '/workspace' && method === 'GET') return snapshot();

  const [, resource, id, action, extra] = path.split('/');
  let draftId;
  if (path === '/profile' && method === 'PUT') {
    workspace.profile = {...validateProfile(input, profile), updatedAt: timestamp(profile.updatedAt)};
  } else if (resource === 'founders' && !extra && ((action === 'saved' && method === 'PUT') || (action === 'draft' && method === 'POST'))) {
    const founder = ranked().find(person => person.id === id);
    if (!founder) throw new ApiError(404, 'Founder not found.');
    if (action === 'saved') {
      if (typeof input.saved !== 'boolean') throw new ApiError(400, 'Choose whether to save this founder.');
      workspace.saved = input.saved ? [...new Set([...saved, id])] : saved.filter(founderId => founderId !== id);
    } else draftId = createOrRegenerate(workspace, founder, input);
  } else if (resource === 'drafts' && !extra) {
    const draft = drafts.find(item => item.id === id);
    if (!draft) throw new ApiError(404, 'Draft not found.');
    if (action === 'activity' && method === 'GET') return {events: draft.events, delivery: draft.receipt};
    if ((method === 'PATCH' && (!action || action === 'outcome')) || (method === 'POST' && action === 'send')) updateDraft(draft, action, input);
    else throw new ApiError(404, 'Workspace action not found.');
  } else {
    throw new ApiError(404, 'Workspace action not found.');
  }
  saveWorkspace(storage, workspace);
  return {...snapshot(), ...(draftId ? {draftId} : {})};
}
