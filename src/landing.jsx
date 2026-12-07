import React, {useEffect, useRef, useState} from 'react';
import {ArrowRight, ArrowUpRight, Building2, Code2, FileText, LockKeyhole, MailCheck, Pause, Play, Send, ShieldCheck} from 'lucide-react';
import {api, Dialog} from './main.jsx';
import {LandingCallToAction, LandingQuestions, MailShowcase, WorkflowShowcase} from './landing-sections.jsx';

export function Wordmark() {
  return <><span className="brand-icon"><Send size={18} strokeWidth={1.7} /></span><span>Lay</span></>;
}

const artworkTiles = [
  {tone: 'cv', icon: FileText},
  {tone: 'founders', icon: Building2},
  {tone: 'projects', icon: Code2},
  {tone: 'send', icon: Send},
];

function HeroArtwork() {
  const [paused, setPaused] = useState(false);
  const motionLabel = paused ? 'Resume hero animation' : 'Pause hero animation';

  return <div className="landing-artwork" data-motion={paused ? 'paused' : 'playing'}>
    <div className="letter-visual">
      <img src="/letterpress.webp" alt="Ivory envelope sealed with burgundy wax beside a fountain pen" width="1240" height="827" fetchPriority="high" />
      <div className="letter-caption"><span className="letter-icon"><MailCheck size={20} /></span><span><strong>Review before sending</strong><small>Read and edit every draft.</small></span></div>
    </div>
    <div className="landing-float-layer" aria-hidden="true">{artworkTiles.map(({tone, icon: Icon}) => <div className={`landing-float landing-float-${tone}`} key={tone}><Icon strokeWidth={1.7} /></div>)}</div>
    <button type="button" className="landing-motion icon-button" onClick={() => setPaused(!paused)} aria-label={motionLabel} title={motionLabel}>
      {paused ? <Play size={15} /> : <Pause size={15} />}
    </button>
  </div>;
}

function StartupDirectory({directory, onBrowse, ready}) {
  const [paused, setPaused] = useState(false);
  const companies = directory?.companies ?? [];
  const motionLabel = paused ? 'Resume startup marquee' : 'Pause startup marquee';

  return <section className="landing-directory" id="directory" aria-labelledby="directory-title">
    <div className="landing-section-title">
      <div><h2 id="directory-title">Explore Indian startups</h2>{directory && <p>{directory.founderCount} founder profiles across {companies.length} companies.</p>}</div>
      <div className="startup-actions">
        <button className="landing-text-link" onClick={onBrowse} disabled={!ready}>Browse all founders <ArrowUpRight size={15} /></button>
        {companies.length > 0 && <button type="button" className="icon-button startup-motion" onClick={() => setPaused(value => !value)} aria-label={motionLabel} title={motionLabel}>
          {paused ? <Play size={15} /> : <Pause size={15} />}
        </button>}
      </div>
    </div>
    {companies.length > 0 && <div className="startup-marquee" data-paused={paused}>
      <div className="startup-track">
        {[false, true].map(duplicate => <ul key={String(duplicate)} className={`startup-list${duplicate ? ' startup-copy' : ''}`} aria-hidden={duplicate || undefined}>
          {companies.map(company => <li key={company.id}>
            <a className="startup-company" href={company.source} target="_blank" rel="noreferrer" tabIndex={duplicate ? -1 : undefined}>
              <span className="landing-company-icon"><Building2 size={18} /></span><span><strong>{company.name}</strong><small>{company.sector}</small></span><ArrowUpRight size={15} />
            </a>
          </li>)}
        </ul>)}
      </div>
    </div>}
  </section>;
}

function AccountForm({session, intent, close, onSession}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const creating = intent === 'setup';
  const title = creating ? 'Create your workspace' : 'Sign in';

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const next = await api(creating ? '/account' : '/session', 'POST', {name, email, password, setupToken: code});
      onSession(next, creating);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return <Dialog title={title} onClose={close} className="account-dialog">
    <span className="account-icon"><LockKeyhole size={21} /></span><h2>{title}</h2>
    <p>{creating ? 'Set up the owner account for this private workspace.' : 'Continue to your founder matches and email drafts.'}</p>
    <form className="account-form" onSubmit={submit}>
      {creating && <label className="form-field"><span>Full name</span><input autoComplete="name" autoFocus value={name} onChange={event => setName(event.target.value)} maxLength={80} required /></label>}
      <label className="form-field"><span>Email address</span><input type="email" autoComplete="username" autoFocus={!creating} value={email} onChange={event => setEmail(event.target.value)} maxLength={254} required /></label>
      <label className="form-field"><span>Password</span><input type="password" autoComplete={creating ? 'new-password' : 'current-password'} value={password} onChange={event => setPassword(event.target.value)} minLength={creating ? 12 : undefined} maxLength={128} required /></label>
      {creating && <span className="password-hint">Use at least 12 characters.</span>}
      {creating && session.setupProtected && <label className="form-field"><span>Workspace setup code</span><input type="password" autoComplete="off" value={code} onChange={event => setCode(event.target.value)} required /></label>}
      {error && <p className="account-error" role="alert">{error}</p>}
      <button type="submit" className="button button-primary" disabled={saving}>{saving ? 'Please wait…' : title} <ArrowRight size={16} /></button>
    </form>
  </Dialog>;
}

export function Landing({session, sessionError, retry, onSession}) {
  const [intent, setIntent] = useState('');
  const [destination, setDestination] = useState('');
  const [directory, setDirectory] = useState(null);
  const [openError, setOpenError] = useState('');
  const content = useRef(null);
  const browser = session?.storage === 'browser';
  useEffect(() => {
    let active = true;
    api('/directory').then(data => { if (active) setDirectory(data); }).catch(() => {});
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const observer = new IntersectionObserver(entries => {
      for (const {isIntersecting, target} of entries) {
        if (!isIntersecting) continue;
        target.dataset.revealed = 'true';
        observer.unobserve(target);
      }
    }, {threshold: 0.16});
    for (const section of content.current.querySelectorAll('[data-reveal]')) observer.observe(section);
    return () => observer.disconnect();
  }, []);
  async function enter(destination = '') {
    if (browser) {
      setOpenError('');
      try { onSession(await api('/session', 'POST'), false, destination); }
      catch (error) { setOpenError(error.message); }
      return;
    }
    setDestination(destination);
    setIntent(session?.needsSetup ? 'setup' : 'signin');
  }
  const action = browser ? 'Try workspace' : session?.needsSetup ? 'Create workspace' : 'Open workspace';
  return <div className="landing">
    <header className="landing-header"><a className="brand landing-brand" href="#home" aria-label="Lay home"><Wordmark /></a><nav className="landing-nav" aria-label="Site navigation"><a href="#how-it-works">How it works</a><a href="#directory">Directory</a><a href="#gmail-setup">{browser ? 'Test delivery' : 'Gmail setup'}</a></nav><button className="button button-secondary landing-signin" disabled={!session} onClick={() => enter()}>{browser ? 'Try workspace' : session?.needsSetup ? 'Create account' : 'Sign in'} <ArrowUpRight size={16} /></button></header>
    <main id="home" className="landing-main" ref={content}>
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-copy">
          <p className="landing-kicker"><span /> Outreach for India’s startup ecosystem</p>
          <h1 id="landing-title">A better first <em>introduction.</em></h1>
          <p className="landing-description">Find Indian startup founders whose work connects with yours. Upload your CV to see why each founder matches, then turn your most relevant projects into a cold email you can make your own.</p>
          <div className="landing-actions"><button className="button button-primary" onClick={() => enter()} disabled={!session}>{action} <ArrowRight size={18} /></button><a className="landing-text-link" href="#directory">Explore the directory <ArrowUpRight size={16} /></a></div>
          <p className="landing-delivery-note"><ShieldCheck size={17} /> {browser ? 'Your profile, drafts, and test receipts stay in this browser.' : <a href="#gmail-setup">Connect Gmail to send a test to your own inbox.</a>}</p>
          {sessionError && <p className="landing-error" role="alert">{sessionError} <button className="text-button" onClick={retry}>Try again</button></p>}
          {openError && <p className="landing-error" role="alert">{openError}</p>}
        </div>
        <HeroArtwork />
      </section>
      <StartupDirectory directory={directory} onBrowse={() => enter('discover')} ready={Boolean(session)} />
      <WorkflowShowcase directory={directory} enter={enter} ready={Boolean(session)} browser={browser} />
      <MailShowcase enter={enter} ready={Boolean(session)} browser={browser} />
      <LandingQuestions browser={browser} />
      <LandingCallToAction enter={enter} ready={Boolean(session)} />
    </main>
    <footer className="landing-footer"><a className="brand landing-brand" href="#home" aria-label="Lay home"><Wordmark /></a><span>Founder outreach for India’s startup ecosystem</span></footer>
    {intent && session && <AccountForm session={session} intent={intent} close={() => setIntent('')} onSession={(next, creating) => onSession(next, creating, destination)} />}
  </div>;
}
