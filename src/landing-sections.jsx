import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Building2, Check, Compass, FileText, Inbox, Link2, ListChecks, Mail, Pause, PenLine, Play, Plus, ShieldCheck } from 'lucide-react';

const steps = [
  {
    id: 'profile', icon: FileText, label: 'Your background', action: 'Set up your profile',
    summary: 'Use the work you’ve already done.',
    title: 'Start with your CV and the role you want.',
    description: 'Import a PDF or text résumé. Review the skills, projects, and links it finds, then save the facts you want to use in your outreach.',
    preview: 'What the workspace uses', rows: ['Skills and experience', 'Relevant projects from your CV', 'Your target role and public links'],
  },
  {
    id: 'discover', icon: Compass, label: 'Founder matching', action: 'Browse founder matches',
    summary: 'See exactly why a founder fits.',
    title: 'Find a real reason to reach out.',
    description: 'Look for founders whose companies align with your skills and interests. Open the match to check the supporting facts and visit the original source.',
    preview: 'Companies in the directory', rows: [],
  },
  {
    id: 'outreach', icon: PenLine, label: 'Email and follow-up', action: 'Open outreach',
    summary: 'Write, review, and track the first email.',
    title: 'Turn a relevant project into a thoughtful email.',
    description: 'Get an editable subject and body built around your target role and projects. Your saved profile links go in the signature, and approved tests appear in your outreach history.',
    preview: 'What goes into the draft', rows: ['A subject tied to the role and company', 'Projects that explain your fit', 'LinkedIn, GitHub, X, and portfolio links'],
  },
  {
    id: 'delivery', icon: Mail, label: 'Gmail test delivery', action: 'Open mail settings',
    summary: 'See your email in your own inbox.',
    title: 'Check the message in your own inbox.',
    description: 'Connect Gmail in Mail settings, then approve a test from the draft editor. Lay sends the test to your connected address so you can check how it reads.',
    preview: 'What you can check in a test', rows: ['Subject and signature in your mail client', 'Links to your profiles and portfolio', 'Delivery status in your outreach history'],
  },
  {
    id: 'tracking', route: 'outreach', icon: ListChecks, label: 'Outreach history', action: 'View outreach history',
    summary: 'Keep the draft and its result together.',
    title: 'Keep track of what happens next.',
    description: 'Open an outreach record to see the drafted email and its test delivery. Add a note or record a follow-up outcome so you can return to the conversation later.',
    preview: 'What the activity log records', rows: ['Draft creation and edits', 'Local capture or SMTP acceptance', 'Follow-up notes and outcomes'],
  },
];

const wrap = index => (index + steps.length) % steps.length;

export function WorkflowShowcase({directory, enter, ready, browser}) {
  const [selection, setSelection] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [inView, setInView] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const stageRef = useRef(null);
  const workflow = browser ? steps.map(step => step.id === 'delivery' ? {
    ...step, label: 'Test delivery', summary: 'Review the test in your workspace.',
    title: 'Check the message before you send it.', description: 'Approve a test from the draft editor. Lay saves the receipt in your browser’s outreach history.',
    rows: ['Reviewed subject and message', 'Links to your profiles and portfolio', 'Capture receipt in your outreach history'],
  } : step) : steps;
  const stage = workflow[selection];
  const spinning = playing && inView && !keyboardFocus && !reducedMotion;

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = event => setReducedMotion(event.matches);
    preference.addEventListener('change', update);
    return () => preference.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(entries => setInView(entries[0].intersectionRatio >= 0.6), {threshold: 0.6});
    observer.observe(stageRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!spinning) return;
    const next = window.setTimeout(() => setSelection(current => wrap(current + 1)), 2200);
    return () => window.clearTimeout(next);
  }, [spinning, selection]);

  function select(index) {
    setSelection(wrap(index));
  }

  return <section className="landing-story-section landing-workflow" id="how-it-works" aria-labelledby="workflow-title">
    <div className="story-heading" data-reveal>
      <h2 id="workflow-title">From your CV to <em>a first conversation.</em></h2>
      <div className="story-intro">
        <h3>Lead with something you’ve built.</h3>
        <p>Pick a project from your CV that connects to what a founder is building. Explore the cards to see how Lay finds that overlap and turns it into an email you can review and edit.</p>
      </div>
    </div>
    <div className="story-gallery" data-reveal>
      <div ref={stageRef} className="story-deck" role="group" aria-label="Explore the outreach workflow" data-playing={spinning}
        onFocusCapture={event => setKeyboardFocus(event.target.matches(':focus-visible'))}
        onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocus(false); }}
        onKeyDown={event => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          const next = wrap(selection + (event.key === 'ArrowLeft' ? -1 : 1));
          select(next);
          stageRef.current.querySelector(`[data-index="${next}"] button`)?.focus();
        }}
      >
        {workflow.map(({icon: Icon, id, label, summary}, index) => {
          const distance = wrap(index - selection + 2) - 2;
          return <div className="story-card-slot" key={id} data-index={index} data-distance={distance}>
            <button type="button" className={`story-card story-card-${id}`} tabIndex={selection === index ? 0 : -1} aria-pressed={selection === index} aria-controls="workflow-detail" onClick={() => select(index)}>
              <span className="story-card-top"><span className="story-card-icon"><Icon size={25} strokeWidth={1.6} /></span><ArrowUpRight size={21} className="story-card-arrow" aria-hidden="true" /></span>
              <Icon className="story-card-art" strokeWidth={1.2} aria-hidden="true" />
              <span className="story-card-label">{label}</span>
              <span className="story-card-summary">{summary}</span>
            </button>
          </div>;
        })}
      </div>
      <div className="story-controls" role="group" aria-label="Workflow card controls">
        <button type="button" className="icon-button" aria-label="Previous workflow card" onClick={() => select(selection - 1)}><ArrowLeft size={18} /></button>
        <div className="story-positions">{workflow.map(({id, label}, index) => <button key={id} type="button" className="story-position" aria-label={`Show ${label.toLowerCase()}`} aria-current={selection === index ? 'true' : undefined} onClick={() => select(index)} />)}</div>
        <button type="button" className="icon-button" aria-label="Next workflow card" onClick={() => select(selection + 1)}><ArrowRight size={18} /></button>
        {!reducedMotion && <button type="button" className="icon-button story-playback" onClick={() => setPlaying(value => !value)} aria-label={playing ? 'Pause workflow cards' : 'Play workflow cards'}>{playing ? <Pause size={16} /> : <Play size={16} />}</button>}
      </div>
    </div>
    <div className="story-detail" id="workflow-detail" data-reveal aria-live={playing && !reducedMotion ? 'off' : 'polite'}>
      <div className="story-detail-grid" key={stage.id}>
        <div className="story-detail-copy">
          <h3>{stage.title}</h3><p>{stage.description}</p>
          <button className="text-button" onClick={() => enter(stage.route ?? stage.id)} disabled={!ready}>{stage.action} <ArrowRight size={16} /></button>
        </div>
        <div className="story-detail-preview">
          <h4>{stage.preview}</h4>
          {stage.id === 'discover' ? (directory?.companies.length ? <ul>{directory.companies.slice(0, 3).map(company => <li key={company.id}>
            <a href={company.source} target="_blank" rel="noreferrer"><Building2 size={17} /><span><strong>{company.name}</strong><small>{company.sector}</small></span><ArrowUpRight size={15} /></a>
          </li>)}</ul> : <p>Company sources are available from the founder directory.</p>) : <ul>{stage.rows.map(row => <li className="story-preview-fact" key={row}><Check size={17} /><span>{row}</span></li>)}</ul>}
        </div>
      </div>
    </div>
  </section>;
}

export function MailShowcase({enter, ready, browser}) {
  return <section className="landing-story-section landing-mail-section" id="gmail-setup" aria-labelledby="mail-story-title">
    <div className="landing-mail-art" data-reveal>
      <img src="/letterpress.webp" width="1240" height="827" alt="" loading="lazy" className="landing-mail-photo" />
      <div className="mail-paper mail-paper-back" aria-hidden="true" />
      <div className="mail-paper mail-paper-front">
        <span className="mail-paper-icon"><Mail size={27} strokeWidth={1.55} /></span><h3>Test delivery</h3>
        <ul>
          <li><Inbox size={19} /><span><strong>Workspace inbox</strong><small>Capture and review the test locally.</small></span></li>
          {!browser && <li><Link2 size={19} /><span><strong>Connected Gmail</strong><small>Send the test to your own address.</small></span></li>}
        </ul>
      </div>
    </div>
    <div className="landing-mail-copy" data-reveal>
      <h2 id="mail-story-title">Read it like <em>a recipient would.</em></h2>
      <p>{browser ? 'Review the subject, body, and links, then approve a test. The receipt appears in the workspace’s outreach history.' : 'Connect Gmail in Mail settings with a Google app password. Once you approve a draft, send a test from the connected mailbox to your own inbox and check how the subject, body, and links look.'}</p>
      <button className="button button-primary" disabled={!ready} onClick={() => enter('delivery')}><Mail size={17} /> Open mail settings <ArrowRight size={17} /></button>
      <div className="mail-note"><ShieldCheck size={18} /> {browser ? 'The browser workspace captures tests without sending email.' : 'The Proofr workspace sends approved tests to your own inbox.'}</div>
    </div>
  </section>;
}

const questions = [
  {title: 'Do I need Gmail to use Lay?', answer: 'You can import your CV, browse founders, create drafts, and capture test messages locally. Connect Gmail when you want to see a test in your own inbox.'},
  {title: 'How are founders ranked?', answer: 'Lay compares your saved skills, interests, education, employers, and city against the directory. Each match shows the factors that contributed and links to the first-party sources.'},
  {title: 'Can I edit the draft before sending?', answer: 'Yes. Both the subject and body are editable. You can also change the target role and regenerate the draft from your latest profile.'},
  {title: 'What happens to my uploaded CV?', answer: 'The uploaded document is processed in memory. Lay saves the profile fields you review and choose to keep.'},
];

export function LandingQuestions({browser}) {
  const [expanded, setExpanded] = useState(0);

  return <section className="landing-story-section landing-questions" aria-labelledby="questions-title">
    <div data-reveal><h2 id="questions-title">A few practical questions.</h2><p>{browser ? 'What to expect before you create a profile or capture a test.' : 'What to expect before you create a profile or connect Gmail.'}</p></div>
    <div className="landing-accordion" data-reveal>{questions.map(({title, answer}, index) => {
      const open = expanded === index;
      return <div key={title} className="landing-question" data-expanded={open}>
        <h3><button type="button" aria-expanded={open} aria-controls={`landing-answer-${index}`} onClick={() => setExpanded(open ? -1 : index)}>{title}<Plus size={18} /></button></h3>
        <div className="landing-answer" id={`landing-answer-${index}`} aria-hidden={!open}><div><p>{browser && index === 0 ? 'You can try the browser workspace without any account. Tests are captured in this browser.' : answer}</p></div></div>
      </div>;
    })}</div>
  </section>;
}

export function LandingCallToAction({enter, ready}) {
  return <section className="landing-endcard" data-reveal aria-labelledby="endcard-title">
    <img src="/letterpress.webp" width="1240" height="827" alt="" loading="lazy" className="endcard-envelope" />
    <div><h2 id="endcard-title">Who would you like to meet?</h2><p>Add your background and see which Indian startup founders match what you want to build next.</p></div>
    <button className="button button-secondary" disabled={!ready} onClick={() => enter('profile')}>Start with your CV <ArrowRight size={18} /></button>
  </section>;
}
