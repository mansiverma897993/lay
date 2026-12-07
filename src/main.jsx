import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDownRight, ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Building2, Check, ChevronRight, CircleHelp,
  Compass, ExternalLink, FileText, Fingerprint, GraduationCap, LayoutGrid, LogOut, Mail, MapPin, Menu, Plus, Radar, Settings2,
  Search, Send, ShieldCheck, Sparkles, UserRound, UsersRound, X,
} from 'lucide-react';
import '@fontsource-variable/inter';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/newsreader/wght-italic.css';
import {Landing, Wordmark} from './landing.jsx';
import { ProfilePage } from './profile.jsx';
import { DeliveryPage } from './delivery.jsx';
import { OutreachPage } from './outreach.jsx';
import './styles.css';
import './cream.css';
import './landing-story.css';

const pages = {
  overview: {label: 'Overview', icon: LayoutGrid}, discover: {label: 'Discover founders', icon: Compass},
  outreach: {label: 'Outreach', icon: Mail}, profile: {label: 'My profile', icon: UserRound},
  delivery: {label: 'Mail settings', icon: Settings2},
};

let browserRequest;

export async function api(path, method = 'GET', data, uploadType) {
  if (browserRequest && path !== '/directory' && path !== '/profile/extract') return browserRequest(path, method, data);
  return serverRequest(path, method, data, uploadType);
}

async function serverRequest(path, method = 'GET', data, uploadType) {
  const response = await fetch(`/api${path}`, {
    method,
    headers: method === 'GET' ? undefined : {'X-Relay-Request': '1', 'Content-Type': uploadType ?? 'application/json'},
    body: data === undefined ? undefined : uploadType ? data : JSON.stringify(data),
  });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'The request failed.');
    error.status = response.status;
    throw error;
  }
  return result;
}

async function getSession() {
  const session = await serverRequest('/session');
  if (session.storage === 'browser') {
    ({requestBrowserWorkspace: browserRequest} = await import('./browser-workspace.js'));
    return browserRequest('/session', 'GET');
  }
  browserRequest = undefined;
  return session;
}

function readRoute() {
  const [name, id] = location.hash.slice(1).split('/');
  return {page: Object.hasOwn(pages, name) ? name : 'overview', id};
}

const initials = value => value.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
export const displayDate = value => value ? new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(value)) : '—';

export function Mark({person, size = ''}) {
  return <span className={`person-mark ${person.color ?? 'blue'} ${size}`} aria-hidden="true">{initials(person.name)}</span>;
}

export function Dialog({title, children, onClose, className = ''}) {
  const dialog = useRef(null);
  useEffect(() => { dialog.current.showModal(); }, []);
  return <dialog ref={dialog} className={`dialog ${className}`} aria-label={title} onCancel={onClose} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="dialog-inner"><button className="icon-button dialog-close" aria-label="Close dialog" onClick={onClose}><X size={19} /></button>{children}</div>
  </dialog>;
}

function Score({item}) {
  return <span className={`score ${item.score >= 35 ? 'score-strong' : ''}`} title={`${item.score} of 100 relevance points`}><span />{item.score} <small>pts</small></span>;
}

function topSignal(person) {
  const first = person.signals[0];
  if (!first) return 'No direct overlap';
  return first.kind === 'education' ? `Shared school · ${first.values[0]}` : first.values.slice(0, 2).join(' · ');
}

function Hero({ready, navigate}) {
  return <section className="hero">
    <div className="hero-copy">
      <h2>{ready ? 'Find your next conversation.' : 'Start with your background.'}</h2>
      <p>{ready ? 'See which Indian startup founders align with your experience and turn that connection into a personal introduction.' : 'Import a CV or add your skills and experience. Lay uses the facts you save to explain who might be a good fit.'}</p>
      <button className="button button-primary hero-button" onClick={() => navigate(ready ? 'discover' : 'profile')}>{ready ? 'Explore your matches' : 'Set up my profile'} <ArrowRight size={17} /></button>
    </div>
    <div className="hero-visual" aria-hidden="true"><img src="/letterpress.webp" alt="" width="1240" height="827" /></div>
  </section>;
}

function FounderTable({founders, openFounder, toggleSaved, compact = false, ready = true}) {
  if (!founders.length) return <div className="empty"><Search size={26} /><h3>No founders found</h3><p>Try a different search or change the filters.</p></div>;
  return <div className={`table-scroll ${compact ? 'compact-table' : ''}`}><table className="founder-table">
    <thead><tr><th scope="col">Founder</th><th scope="col">{ready ? 'Match reason' : 'Sector'}</th><th scope="col">Relevance</th>{!compact && <th scope="col"><span className="sr-only">Save</span></th>}<th scope="col"><span className="sr-only">View</span></th></tr></thead>
    <tbody>{founders.map(person => <tr key={person.id}>
      <td><button className="table-person" onClick={() => openFounder(person.id)}><Mark person={person} /><span><strong>{person.name}</strong><small>{person.role} · {person.company}</small>{!compact && <small className="mobile-reason">{ready ? topSignal(person) : person.sector}</small>}</span></button></td>
      <td className="signal-cell"><span className="reason-chip" title={ready ? topSignal(person) : person.sector}>{ready ? topSignal(person) : person.sector}</span></td>
      <td>{ready ? <Score item={person} /> : <span className="score" aria-label="Profile required for ranking">—</span>}</td>
      {!compact && <td><button className={`icon-button bookmark ${person.saved ? 'selected' : ''}`} aria-label={`${person.saved ? 'Remove saved' : 'Save'} ${person.name}`} aria-pressed={person.saved} onClick={() => toggleSaved(person)}><Bookmark size={17} /></button></td>}
      <td><button className="icon-button row-arrow" aria-label={`Open ${person.name}`} onClick={() => openFounder(person.id)}><ChevronRight size={17} /></button></td>
    </tr>)}</tbody>
  </table></div>;
}

function Overview({workspace, account, navigate, openFounder}) {
  const {profile, founders, drafts} = workspace;
  const ready = Boolean(profile.updatedAt);
  const companyCount = new Set(founders.map(person => person.companyId)).size;
  const stats = [
    {label: 'Founder profiles', value: founders.length, detail: `${companyCount} sourced startups`, icon: UsersRound, tone: 'blue', page: 'discover'},
    {label: 'Relevant matches', value: ready ? founders.filter(person => person.score >= 35).length : '—', detail: ready ? '35+ relevance points' : 'Add your profile to rank', icon: Radar, tone: 'purple', page: ready ? 'discover' : 'profile'},
    {label: 'Drafts to review', value: drafts.filter(draft => draft.status === 'draft').length, detail: 'Ready for your edits', icon: FileText, tone: 'sky', page: 'outreach'},
    {label: 'Tests dispatched', value: drafts.filter(draft => draft.sent_at).length, detail: 'Capture or self-send', icon: Send, tone: 'mint', page: 'outreach'},
  ];
  const steps = [
    {icon: UserRound, title: 'Add your background', detail: ready ? 'Profile saved' : 'Import a CV or enter your details', page: 'profile', done: ready},
    {icon: Compass, title: 'Find a founder', detail: 'See what you have in common', page: 'discover', done: drafts.length > 0},
    {icon: Mail, title: 'Review and test', detail: 'Edit a draft and log a test send', page: 'outreach', done: drafts.some(draft => draft.sent_at)},
  ];
  return <>
    <div className="page-heading overview-heading"><div><h1>Welcome, {(profile.name || account.name).split(' ')[0]}.</h1><p>Your founder directory, email drafts, and outreach activity.</p></div><button className="button button-secondary" onClick={() => navigate('discover')}><Plus size={18} /> New outreach</button></div>
    <Hero ready={ready} navigate={navigate} />
    <section className="stats-grid" aria-label="Workspace statistics">{stats.map(({label, value, detail, icon: Icon, tone, page}) => <button className="stat-card" key={label} onClick={() => navigate(page)}><span className={`stat-icon ${tone}`}><Icon size={19} /></span><ArrowUpRight className="stat-arrow" size={16} /><span className="stat-label">{label}</span><strong>{value}</strong><small>{detail}</small></button>)}</section>
    <div className="dashboard-grid">
      <section className="panel matches-panel"><div className="panel-head"><div><h2>{ready ? 'Top matches' : 'Founder directory'}</h2><p>{ready ? 'Ranked against your background and interests.' : 'Browse founders with first-party sources.'}</p></div><button className="text-button" onClick={() => navigate('discover')}>View all <ArrowRight size={15} /></button></div><FounderTable founders={founders.slice(0, 4)} openFounder={openFounder} compact ready={ready} /></section>
      <section className="panel workflow-panel"><div className="panel-head"><div><h2>Your workflow</h2><p>From profile to first hello.</p></div></div><div className="workflow-steps">{steps.map(({icon: Icon, title, detail, page, done}) => <button className="workflow-step" key={title} onClick={() => navigate(page)}><span className={`workflow-icon ${done ? 'done' : ''}`}>{done ? <Check size={17} /> : <Icon size={17} />}</span><span><strong>{title}</strong><small>{detail}</small></span><ChevronRight size={16} className="workflow-arrow" /></button>)}</div><div className="panel-foot"><ShieldCheck size={15} /> {workspace.delivery.mode === 'capture' ? 'Test emails stay in this workspace.' : 'Test emails go to your configured inbox.'}</div></section>
    </div>
  </>;
}

function Discover({founders, openFounder, toggleSaved, query, setQuery, ready, navigate}) {
  const [sector, setSector] = useState('All sectors');
  const [saved, setSaved] = useState(false);
  const [sort, setSort] = useState('match');
  const sectors = [...new Set(founders.map(person => person.sector))].sort();
  const displayed = founders.filter(person => {
    const haystack = [person.name, person.company, person.role, person.city, person.sector, ...person.skills, ...person.topics].join(' ').toLowerCase();
    return (!saved || person.saved) && (sector === 'All sectors' || person.sector === sector) && query.toLowerCase().trim().split(/\s+/).every(term => haystack.includes(term));
  });
  if (sort === 'name') displayed.sort((a, b) => a.name.localeCompare(b.name));
  return <>
    <div className="page-heading"><div><h1>Discover founders</h1><p>{ready ? 'Find people across India’s startup ecosystem, ranked by relevance to you.' : 'Explore first-party founder biographies and company sources.'}</p></div>{!ready && <button className="button button-secondary" onClick={() => navigate('profile')}>Add a profile to rank <ArrowRight size={16} /></button>}</div>
    <section className="panel discover-panel">
      <div className="discover-tools"><div className="segmented"><button className={!saved ? 'active' : ''} onClick={() => setSaved(false)}>All founders</button><button className={saved ? 'active' : ''} onClick={() => setSaved(true)}><Bookmark size={15} /> Saved <span>{founders.filter(person => person.saved).length}</span></button></div>
        <div className="discover-filters"><label className="input-search"><Search size={17} /><input aria-label="Search founders" placeholder="Search names, skills, companies…" value={query} onChange={event => setQuery(event.target.value)} />{query && <button aria-label="Clear search" className="icon-button" onClick={() => setQuery('')}><X size={15} /></button>}</label>
          <select aria-label="Filter by sector" value={sector} onChange={event => setSector(event.target.value)}>{['All sectors', ...sectors].map(value => <option key={value}>{value}</option>)}</select>
          <select aria-label="Sort founders" value={ready ? sort : 'name'} onChange={event => setSort(event.target.value)} disabled={!ready}>{ready && <option value="match">Most relevant</option>}<option value="name">Name A–Z</option></select>
        </div>
      </div>
      <div className="results-label"><strong>{displayed.length}</strong> {displayed.length === 1 ? 'founder' : 'founders'} <span>{ready ? 'Relevance points reflect matching evidence.' : 'Includes a source link for each founder.'}</span></div>
      <FounderTable founders={displayed} openFounder={openFounder} toggleSaved={toggleSaved} ready={ready} />
    </section>
  </>;
}

function FounderDetail({person, draft, close, onDraft, toggleSaved, busy, ready}) {
  const icons = {education: GraduationCap, experience: Building2, skill: Fingerprint, interest: Sparkles, location: MapPin};
  return <Dialog title={person.name} className="founder-dialog" onClose={close}>
    <div className="detail-hero"><Mark person={person} size="large" /><div><h2>{person.name}</h2><p>{person.role} · {person.company}</p><span><MapPin size={14} /> {person.city}, India <i /> {person.sector}</span></div></div>
    <section className="detail-section relevance-section"><div className="section-line"><h3>Match evidence</h3>{ready && <Score item={person} />}</div>
      {person.signals.length ? <div className="detail-signals">{person.signals.map(signal => { const Icon = icons[signal.kind]; return <div className="detail-signal" key={signal.kind}><span className="workflow-icon"><Icon size={16} /></span><div><strong>{signal.label}</strong><small>{signal.values.join(' · ')}</small></div><b>+{signal.points}</b></div>; })}</div> : <p>{ready ? 'No direct overlap in your saved profile.' : 'Add your background to see how this founder fits.'}</p>}
    </section>
    <section className="detail-section"><h3>Background</h3><p>{person.background}</p>{(person.education.length > 0 || person.companies.length > 0) && <div className="tag-row">{[...person.education, ...person.companies].map(tag => <span className="reason-chip" key={tag}>{tag}</span>)}</div>}<a className="text-button source-link" href={person.founderSource} target="_blank" rel="noreferrer">Founder source <ExternalLink size={13} /></a></section>
    <section className="detail-section"><h3>About {person.company}</h3><p>{person.company} builds {person.product}.</p><div className="inline-links"><a className="text-button" href={person.companySource} target="_blank" rel="noreferrer">Company source <ExternalLink size={13} /></a><a className="text-button" href={person.career} target="_blank" rel="noreferrer">Careers <ExternalLink size={13} /></a></div></section>
    <div className="dialog-actions"><button className="button button-secondary" onClick={() => toggleSaved(person)} disabled={busy}><Bookmark size={16} fill={person.saved ? 'currentColor' : 'none'} /> {person.saved ? 'Saved' : 'Save founder'}</button><button className="button button-primary" onClick={() => onDraft(person)} disabled={busy}><Mail size={16} /> {draft ? 'Open email' : ready ? 'Create email draft' : 'Set up my profile'}</button></div>
  </Dialog>;
}

function GlobalSearch({founders, close, openFounder}) {
  const [value, setValue] = useState('');
  const results = founders.filter(person => `${person.name} ${person.company} ${person.sector}`.toLowerCase().includes(value.trim().toLowerCase())).slice(0, 7);
  return <Dialog title="Quick search" onClose={close} className="search-dialog"><h2>Find a founder</h2><label className="input-search"><Search size={18} /><input autoFocus value={value} onChange={event => setValue(event.target.value)} placeholder="Search name, company or sector" aria-label="Quick search" /></label><div className="quick-results">{results.map(person => <button key={person.id} onClick={() => { close(); openFounder(person.id); }}><Mark person={person} /><span><strong>{person.name}</strong><small>{person.company}</small></span><ArrowDownRight size={16} /></button>)}{!results.length && <p>No founders found.</p>}</div></Dialog>;
}

function App({account, onSignedOut, refreshSession}) {
  const [workspace, setWorkspace] = useState(null);
  const [pageError, setPageError] = useState('');
  const [route, setRoute] = useState(readRoute);
  const [selected, setSelected] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  function load() {
    setPageError('');
    return api('/workspace').then(setWorkspace).catch(error => {
      if (error.status === 401) refreshSession();
      else setPageError(error.message);
    });
  }
  useEffect(() => { load(); }, []);
  useEffect(() => {
    const onHash = () => { setRoute(readRoute()); setSelected(null); setMobileOpen(false); window.scrollTo(0, 0); };
    const onKey = event => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearchOpen(open => !open); } };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('hashchange', onHash); window.removeEventListener('keydown', onKey); };
  }, []);
  useEffect(() => { if (feedback?.type === 'success') { const timer = setTimeout(() => setFeedback(null), 4500); return () => clearTimeout(timer); } }, [feedback]);

  function navigate(page, id) {
    location.hash = id ? `${page}/${id}` : page;
    setSelected(null);
    setMobileOpen(false);
  }

  async function mutate(path, method, payload, message) {
    if (pending.current) return null;
    pending.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await api(path, method, payload);
      setWorkspace(result);
      if (message) setFeedback({type: 'success', message});
      return result;
    } catch (error) {
      if (error.status === 401) { refreshSession(); return null; }
      try { setWorkspace(await api('/workspace')); } catch { /* Keep current data if the connection is down. */ }
      setFeedback({type: 'error', message: error.message});
      return null;
    } finally { pending.current = false; setBusy(false); }
  }

  async function signOut() {
    setBusy(true);
    try { onSignedOut(await api('/session', 'DELETE')); }
    catch (error) { setFeedback({type: 'error', message: error.message}); }
    finally { setBusy(false); }
  }

  const profile = workspace?.profile;
  const founder = workspace?.founders.find(person => person.id === selected);
  const unread = workspace?.drafts.filter(draft => draft.status === 'draft').length;
  const toggleSaved = person => mutate(`/founders/${person.id}/saved`, 'PUT', {saved: !person.saved}, person.saved ? 'Founder removed from saved.' : 'Founder saved.');
  async function onDraft(person) {
    const existing = workspace.drafts.find(draft => draft.founder_id === person.id);
    if (existing) return navigate('outreach', existing.id);
    if (!profile.updatedAt) return navigate('profile');
    const result = await mutate(`/founders/${person.id}/draft`, 'POST', {}, 'Email draft created.');
    if (result) navigate('outreach', result.draftId);
  }

  return <div className="app-shell">
    <a href="#main-content" className="skip-link" onClick={event => { event.preventDefault(); document.getElementById('main-content')?.focus(); }}>Skip to content</a>
    {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
    <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
      <button className="brand" onClick={() => navigate('overview')}><Wordmark /></button>
      <div className="nav-set"><div className="nav-label">WORKSPACE</div>{Object.entries(pages).map(([key, {label, icon: Icon}]) => <a className={`nav-item ${route.page === key ? 'active' : ''}`} aria-current={route.page === key ? 'page' : undefined} href={`#${key}`} key={key} onClick={() => setMobileOpen(false)}><Icon size={19} /> {label}{key === 'outreach' && unread > 0 && <span className="nav-count">{unread}</span>}</a>)}</div>
      <div className="sidebar-bottom"><div className="side-mode"><span className="side-mode-icon"><ShieldCheck size={17} /></span><div><strong>Delivery mode</strong><small>{workspace?.delivery.mode === 'smtp' ? 'Self-send via SMTP' : 'Local test inbox'}</small></div></div><button className="nav-item help-button" onClick={() => {setHelpOpen(true); setMobileOpen(false);}}><CircleHelp size={18} /> Workspace guide</button><div className="side-user"><span className="user-avatar">{initials(account.name)}</span><span className="side-identity"><strong>{account.name}</strong><small title={account.email}>{account.email}</small></span></div><button className="nav-item signout-item" onClick={signOut} disabled={busy}><LogOut size={17} /> {account.guest ? 'Back to home' : 'Sign out'}</button></div>
    </aside>
    <div className="app-body"><header className="topbar"><div className="crumb"><button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileOpen(true)}><Menu size={22} /></button><span>Workspace</span><ChevronRight size={14} /><strong>{pages[route.page].label}</strong></div><div className="top-actions"><button className="global-search" aria-label="Find a founder" onClick={() => setSearchOpen(true)} disabled={!workspace}><Search size={17} /><span>Find a founder</span><kbd>Ctrl K</kbd></button><button className="user-avatar top-avatar" aria-label="Open my profile" onClick={() => navigate('profile')}>{initials(account.name)}</button></div></header>
      <main className="main-content" id="main-content" tabIndex={-1}>
        {!workspace && <div className="panel empty loading-panel" role={pageError ? 'alert' : 'status'}><Compass size={32} /><h2>{pageError ? 'Workspace unavailable' : 'Opening workspace…'}</h2>{pageError && <><p>{pageError}</p><button className="button button-primary" onClick={load}>Try again</button></>}</div>}
        {workspace && route.page === 'overview' && <Overview workspace={workspace} account={account} navigate={navigate} openFounder={setSelected} />}
        {workspace && route.page === 'discover' && <Discover founders={workspace.founders} openFounder={setSelected} toggleSaved={toggleSaved} query={query} setQuery={setQuery} ready={Boolean(profile.updatedAt)} navigate={navigate} />}
        {workspace && route.page === 'profile' && <ProfilePage profile={profile} account={account} mutate={mutate} busy={busy} navigate={navigate} />}
        {workspace && route.page === 'delivery' && <DeliveryPage delivery={workspace.delivery} account={account} mutate={mutate} busy={busy} />}
        {workspace && route.page === 'outreach' && <OutreachPage workspace={workspace} id={route.id} navigate={navigate} openFounder={setSelected} mutate={mutate} busy={busy} />}
      </main>
    </div>
    {founder && <FounderDetail person={founder} close={() => setSelected(null)} draft={workspace.drafts.find(draft => draft.founder_id === founder.id)} onDraft={onDraft} toggleSaved={toggleSaved} busy={busy} ready={Boolean(profile.updatedAt)} />}
    {searchOpen && workspace && <GlobalSearch founders={workspace.founders} close={() => setSearchOpen(false)} openFounder={setSelected} />}
    {helpOpen && <Dialog title="Workspace guide" onClose={() => setHelpOpen(false)}><h2>Workspace guide</h2><ol className="guide-list"><li>Import a CV or add your own background under My profile.</li><li>Open a founder to see the source links and relevance points.</li><li>Create and review an email draft, then confirm a test send.</li><li>Open Outreach to review the delivery receipt and record a follow-up.</li></ol><div className="info-box"><ShieldCheck size={18} /> Delivery is limited to local capture or a configured test inbox.</div></Dialog>}
    {feedback && <div className={`toast ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.type === 'success' ? <Check size={18} /> : <CircleHelp size={18} />}<span>{feedback.message}</span><button className="icon-button" aria-label="Dismiss message" onClick={() => setFeedback(null)}><X size={16} /></button></div>}
  </div>;
}

function SessionGate() {
  const [session, setSession] = useState(null);
  const [error, setError] = useState('');

  async function refreshSession() {
    setError('');
    try { setSession(await getSession()); }
    catch (failure) { setError(failure.message); }
  }

  useEffect(() => { refreshSession(); }, []);

  function enterWorkspace(next, creating, destination) {
    const {page, id} = readRoute();
    const requestedRoute = id ? `${page}/${id}` : page;
    history.replaceState(null, '', `#${destination || (creating ? 'profile' : requestedRoute)}`);
    window.scrollTo(0, 0);
    setSession(next);
  }

  function exitWorkspace(next) {
    history.replaceState(null, '', location.pathname + location.search);
    window.scrollTo(0, 0);
    setSession(next);
  }

  return session?.account ? <App account={session.account} onSignedOut={exitWorkspace} refreshSession={refreshSession} /> : <Landing session={session} sessionError={error} retry={refreshSession} onSession={enterWorkspace} />;
}

createRoot(document.getElementById('root')).render(<SessionGate />);
