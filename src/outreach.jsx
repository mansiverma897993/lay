import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronRight, Clipboard, Clock3, ExternalLink, FileText, Inbox, Mail, RefreshCw, Save, Send, ShieldCheck, Sparkles } from 'lucide-react';
import { api, displayDate, Mark } from './main.jsx';

const states = {draft: 'Draft', sending: 'Delivery pending', captured: 'Test captured', sent: 'Test sent', replied: 'Replied', meeting: 'Meeting booked', closed: 'Closed'};

function Badge({status}) {
  return <span className={`status-badge ${status}`}><i /> {states[status]}</span>;
}

function OutreachList({workspace, navigate}) {
  const [filter, setFilter] = useState('all');
  const {drafts, founders} = workspace;
  const rows = drafts.filter(draft => filter === 'all' || (filter === 'draft' ? draft.status === 'draft' : draft.status !== 'draft'));
  const filters = [{id: 'all', name: 'All activity', count: drafts.length}, {id: 'draft', name: 'Drafts', count: drafts.filter(draft => draft.status === 'draft').length}, {id: 'tracked', name: 'Tracking', count: drafts.filter(draft => draft.status !== 'draft').length}];
  return <><div className="page-heading"><div><h1>Outreach</h1><p>Review drafts, check test deliveries, and track what happened next.</p></div><button className="button button-primary" onClick={() => navigate('discover')}><Sparkles size={17} /> Find a founder</button></div>
    <section className="panel outreach-list"><div className="discover-tools"><div className="segmented">{filters.map(item => <button key={item.id} className={filter === item.id ? 'active' : ''} onClick={() => setFilter(item.id)}>{item.name} <span>{item.count}</span></button>)}</div></div>
      {!rows.length ? <div className="empty outreach-empty"><span className="stat-icon blue"><Inbox size={23} /></span><h3>{drafts.length ? 'Nothing in this view' : 'Your outreach starts here'}</h3><p>{drafts.length ? 'Switch to all activity to see your workspace.' : 'Open a founder profile and create a personalized email draft.'}</p><button className="button button-secondary" onClick={() => drafts.length ? setFilter('all') : navigate('discover')}>{drafts.length ? 'View all activity' : 'Discover founders'} <ArrowRight size={16} /></button></div> :
        <div className="outreach-rows">{rows.map(draft => {const person = founders.find(item => item.id === draft.founder_id); return <button key={draft.id} className="outreach-row" onClick={() => navigate('outreach', draft.id)}><Mark person={person} /><span className="outreach-subject"><strong>{draft.subject}</strong><small>{person.name} · {person.company}</small></span><Badge status={draft.status} /><span className="outreach-time">{displayDate(draft.updated_at)}</span><ChevronRight size={18} /></button>;})}</div>}
    </section></>;
}

function DraftEditor({draft, person, profile, delivery, navigate, openFounder, mutate, busy}) {
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [outcome, setOutcome] = useState(draft.status);
  const [note, setNote] = useState(draft.note);
  const [confirm, setConfirm] = useState('');
  const [role, setRole] = useState(draft.evidence.targetRole || profile.targetRole);
  const [activity, setActivity] = useState(null);
  const [activityError, setActivityError] = useState('');
  const [copied, setCopied] = useState('');
  const editable = draft.status === 'draft';
  const changed = subject.trim() !== draft.subject || body.trim() !== draft.body;
  const trackable = Boolean(draft.delivery_mode);
  const profileLinks = [['LinkedIn', draft.evidence.links?.linkedin], ['GitHub', draft.evidence.links?.github], ['X', draft.evidence.links?.x], ['Portfolio', draft.evidence.links?.portfolio]].filter(([, url]) => url);

  useEffect(() => {
    let current = true;
    api(`/drafts/${draft.id}/activity`).then(result => {if (current) setActivity(result);}).catch(error => {if (current) setActivityError(error.message);});
    return () => {current = false;};
  }, [draft.id, draft.updated_at]);

  async function save() {
    return mutate(`/drafts/${draft.id}`, 'PATCH', {subject, body, updatedAt: draft.updated_at}, 'Draft edits saved.');
  }

  async function send() {
    const result = changed ? await save() : null;
    if (changed && !result) return;
    const reviewed = result?.drafts.find(item => item.id === draft.id) ?? draft;
    await mutate(`/drafts/${draft.id}/send`, 'POST', {confirmed: true, updatedAt: reviewed.updated_at, deliveryMode: delivery.mode, deliveryRecipient: delivery.recipient}, delivery.mode === 'capture' ? 'Test captured in outreach history.' : 'Test accepted by your mail server.');
    setConfirm('');
  }

  async function copyDraft() {
    try { await navigator.clipboard.writeText(`${subject}\n\n${body}`); setCopied('Copied to clipboard'); }
    catch { setCopied('Clipboard unavailable. Select the draft text to copy it.'); }
  }

  async function regenerate() {
    const result = await mutate(`/founders/${person.id}/draft`, 'POST', {regenerate: true, targetRole: role, updatedAt: draft.updated_at}, 'Draft regenerated.');
    if (result) setConfirm('');
  }

  return <>
    <button className="text-button back-link" onClick={() => navigate('outreach')}><ArrowLeft size={16} /> Back to outreach</button>
    <div className="page-heading editor-heading"><div><h1>{editable ? 'Review email draft' : 'Outreach record'}</h1><p>{editable ? 'Make it sound like you, then run a test send.' : 'Review your message and record any follow-up.'}</p></div><Badge status={draft.status} /></div>
    <div className="editor-grid">
      <section className="panel editor-panel"><div className="editor-recipient"><Mark person={person} /><div><small>FOUNDER CONTEXT</small><button className="text-button" onClick={() => openFounder(person.id)}>{person.name} <ChevronRight size={14} /></button><span>{person.role} · {person.company}</span></div></div>
        <div className="editor-fields"><label className="form-field"><span>Subject</span><input value={subject} onChange={event => setSubject(event.target.value)} readOnly={!editable} maxLength={160} disabled={busy} /></label><label className="form-field"><span id="message-label">Message</span><textarea aria-labelledby="message-label" value={body} onChange={event => setBody(event.target.value)} readOnly={!editable} rows={18} maxLength={6000} disabled={busy} /></label></div>
        <div className="editor-toolbar"><button className="button button-secondary" onClick={copyDraft}><Clipboard size={16} /> Copy draft</button>{editable && <><button className="button button-secondary" title="Regenerate from your latest profile" aria-label="Regenerate draft" onClick={() => setConfirm('regenerate')} disabled={busy}><RefreshCw size={16} /> Regenerate</button><button className="button button-secondary save-draft" onClick={save} disabled={busy || !changed || !subject.trim() || !body.trim()}><Save size={16} /> Save edits</button></>}</div>
        {copied && <p role="status" className="copy-result">{copied}</p>}
        {confirm === 'regenerate' && <div className="confirm-box"><div><strong>Replace this draft?</strong><p>A new draft will use your latest saved profile and replace the current text.</p></div><label className="form-field regenerate-role"><span>Target role for this email</span><input value={role} onChange={event => setRole(event.target.value)} maxLength={100} placeholder={profile.targetRole || 'Use your saved profile and company fit'} /></label><button className="button button-secondary" onClick={() => setConfirm('')}>Cancel</button><button className="button button-primary" disabled={busy} onClick={regenerate}>Regenerate email</button></div>}
        <div className="delivery-strip"><ShieldCheck size={21} /><div><strong>{delivery.mode === 'capture' ? 'Local capture' : 'Self-send only'}</strong><small>{delivery.mode === 'capture' ? 'The test is saved to the local outreach log.' : `The test goes to ${delivery.recipient}.`}</small>{editable && delivery.connectable && delivery.mode === 'capture' && <button className="text-button" onClick={() => navigate('delivery')}>Connect Gmail <ArrowRight size={14} /></button>}</div>{editable && <button className="button button-primary" onClick={() => setConfirm('send')} disabled={busy || !subject.trim() || !body.trim()}><Send size={16} /> Test send</button>}</div>
        {confirm === 'send' && <div className="confirm-box"><div><strong>Confirm test send</strong><p>{delivery.mode === 'capture' ? 'Capture this reviewed message in the local test inbox.' : `Send this reviewed message to ${delivery.recipient}.`}</p></div><button className="button button-secondary" disabled={busy} onClick={() => setConfirm('')}>Cancel</button><button className="button button-primary" disabled={busy} onClick={send}>{busy ? 'Submitting…' : 'Confirm test send'}</button></div>}
      </section>
      <aside className="editor-side">
        <section className="panel import-panel"><span className="stat-icon purple"><Sparkles size={20} /></span><h2>Personalization evidence</h2>
          {draft.evidence.targetRole && <div className="draft-evidence-block"><h3>Target role</h3><p>{draft.evidence.targetRole}</p></div>}
          {draft.evidence.signal ? <><p>{draft.evidence.signal.label}</p><div className="tag-row">{draft.evidence.signal.values.map(value => <span className="reason-chip" key={value}>{value}</span>)}</div></> : <p>This draft uses a public company fact.</p>}
          <a className="text-button source-link" href={draft.evidence.source} target="_blank" rel="noreferrer">View source <ExternalLink size={13} /></a>
          {draft.evidence.projects?.length > 0 && <div className="draft-evidence-block"><h3>Projects used</h3><ul>{draft.evidence.projects.map(({title, reasons}, index) => <li key={`${title}-${index}`}><strong>{title}</strong>{reasons.length > 0 && <small>{reasons.join(' · ')}</small>}</li>)}</ul></div>}
          {profileLinks.length > 0 && <div className="draft-evidence-block"><h3>Signature links</h3><div className="inline-links">{profileLinks.map(([label, url]) => <a className="text-button" href={url} target="_blank" rel="noreferrer" key={label}>{label} <ExternalLink size={13} /></a>)}</div></div>}
          {editable && (!draft.evidence.projects?.length || !profileLinks.length) && <button className="text-button source-link" onClick={() => navigate('profile')}>Add projects or links to your profile <ArrowRight size={14} /></button>}
        </section>
        <section className="panel import-panel"><span className="stat-icon sky"><Clock3 size={20} /></span><h2>Activity</h2>{activityError && <p role="alert">{activityError}</p>}{!activity && !activityError && <p>Loading activity…</p>}{activity?.delivery && <div className="receipt"><Check size={15} /><div><strong>{activity.delivery.mode === 'capture' ? 'Captured locally' : 'Accepted by SMTP'}</strong><small>{activity.delivery.mode === 'capture' ? 'Saved to the workspace test inbox' : activity.delivery.recipient}</small></div></div>}{activity?.events.map(event => <div className="timeline-event" key={event.id}><span /><div><strong>{event.event}</strong><small>{displayDate(event.created_at)}</small></div></div>)}{draft.status === 'sending' && <p>Delivery has no receipt yet. Check your SMTP test inbox before taking any further action.</p>}</section>
        {trackable && <form className="panel import-panel outcome-panel" onSubmit={event => {event.preventDefault(); mutate(`/drafts/${draft.id}/outcome`, 'PATCH', {status: outcome, note}, 'Outreach outcome updated.');}}><span className="stat-icon mint"><Mail size={20} /></span><h2>Follow-up</h2><p>Record an outcome manually for this test record.</p><label className="form-field"><span id="outcome-label">Outcome</span><select aria-labelledby="outcome-label" value={outcome} onChange={event => setOutcome(event.target.value)}><option value={draft.delivery_mode === 'capture' ? 'captured' : 'sent'}>{draft.delivery_mode === 'capture' ? states.captured : states.sent}</option><option value="replied">Replied</option><option value="meeting">Meeting booked</option><option value="closed">Closed</option></select></label><label className="form-field"><span id="note-label">Note</span><textarea aria-labelledby="note-label" rows={3} maxLength={1000} value={note} onChange={event => setNote(event.target.value)} placeholder="Add context or a next step" /></label><button className="button button-secondary" disabled={busy || (outcome === draft.status && note.trim() === draft.note)}>Update outcome</button></form>}
      </aside>
    </div>
  </>;
}

export function OutreachPage({workspace, id, navigate, openFounder, mutate, busy}) {
  if (!id) return <OutreachList workspace={workspace} navigate={navigate} />;
  const draft = workspace.drafts.find(item => String(item.id) === id);
  if (!draft) return <div className="panel empty"><FileText size={26} /><h2>Draft not found</h2><button className="button button-secondary" onClick={() => navigate('outreach')}>Back to outreach</button></div>;
  return <DraftEditor key={`${draft.id}:${draft.updated_at}`} draft={draft} person={workspace.founders.find(person => person.id === draft.founder_id)} profile={workspace.profile} delivery={workspace.delivery} navigate={navigate} openFounder={openFounder} mutate={mutate} busy={busy} />;
}
