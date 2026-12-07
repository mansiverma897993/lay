import React, { useRef, useState } from 'react';
import { ArrowRight, BriefcaseBusiness, Check, FileUp, Fingerprint, GraduationCap, Link2, Plus, Save, Trash2, UserRound } from 'lucide-react';
import { api } from './main.jsx';

const platforms = [
  {key: 'linkedin', label: 'LinkedIn', placeholder: 'linkedin.com/in/your-profile'},
  {key: 'github', label: 'GitHub', placeholder: 'github.com/your-username'},
  {key: 'x', label: 'X', placeholder: 'x.com/your-handle'},
  {key: 'portfolio', label: 'Portfolio', placeholder: 'Your portfolio website'},
];
const splitTerms = value => value.split(',').map(term => term.trim()).filter(Boolean);

function formFrom(profile) {
  return {...profile, education: profile.education.join(', '), companies: profile.companies.join(', '), skills: profile.skills.join(', '), interests: profile.interests.join(', '), projects: profile.projects.map(project => ({...project, skills: project.skills.join(', ')}))};
}

function mergeProjects(current, imported) {
  const projects = new Map(current.map(project => [project.title.toLowerCase(), project]));
  for (const project of imported) {
    const key = project.title.toLowerCase();
    if (!projects.has(key) && projects.size < 8) projects.set(key, {...project, skills: project.skills.join(', ')});
  }
  return [...projects.values()];
}

export function ProfilePage({profile, account, mutate, busy, navigate}) {
  const [form, setForm] = useState(() => formFrom({...profile, name: profile.name || (account.guest ? '' : account.name)}));
  const [uploading, setUploading] = useState(false);
  const [upload, setUpload] = useState(null);
  const [dragged, setDragged] = useState(false);
  const fileInput = useRef(null);
  const lock = useRef(false);
  const fields = ['education', 'companies', 'skills', 'interests'];

  async function extract(file) {
    if (!file || lock.current) return;
    if (!/\.(pdf|txt)$/i.test(file.name) || file.size > 4 * 1024 * 1024) {
      setUpload({type: 'error', message: 'Choose a PDF or plain text file up to 4 MB.'});
      return;
    }
    lock.current = true;
    setUploading(true);
    setUpload(null);
    try {
      const {facts} = await api('/profile/extract', 'POST', file, /\.pdf$/i.test(file.name) ? 'application/pdf' : 'text/plain');
      const count = fields.reduce((sum, name) => sum + facts[name].length, Number(Boolean(facts.name)));
      const projectCount = facts.projects.length;
      const linkCount = Object.keys(facts.links).length;
      setForm(previous => ({
        ...previous, name: facts.name || previous.name, source: 'CV + manual review',
        ...Object.fromEntries(fields.filter(name => facts[name].length).map(name => [name, facts[name].join(', ')])),
        projects: mergeProjects(previous.projects, facts.projects),
        links: Object.fromEntries(platforms.map(({key}) => [key, previous.links[key] || facts.links[key] || ''])),
      }));
      const projectLabel = `${projectCount} ${projectCount === 1 ? 'project' : 'projects'}`;
      const linkLabel = `${linkCount} profile ${linkCount === 1 ? 'link' : 'links'}`;
      setUpload({type: 'success', message: `Found ${count} profile facts, ${projectLabel}, and ${linkLabel} in ${file.name}. Review the suggestions before saving.`});
    } catch (error) { setUpload({type: 'error', message: error.message}); }
    finally { lock.current = false; setUploading(false); }
  }

  async function save(event) {
    event.preventDefault();
    const draft = {...form,
      ...Object.fromEntries(fields.map(name => [name, splitTerms(form[name])])),
      projects: form.projects.map(project => ({...project, skills: splitTerms(project.skills)})),
    };
    const result = await mutate('/profile', 'PUT', draft, 'Profile saved. Founder ranks updated.');
    if (result) setForm(formFrom(result.profile));
  }

  function field(name, label, placeholder, max, extra = {}) {
    return <label className="form-field"><span>{label}</span><input value={form[name]} maxLength={max} onChange={event => setForm({...form, [name]: event.target.value})} placeholder={placeholder} {...extra} /></label>;
  }

  function updateProject(index, values) {
    setForm(previous => ({...previous, projects: previous.projects.map((project, i) => i === index ? {...project, ...values} : project)}));
  }

  return <>
    <div className="page-heading"><div><h1>My profile</h1><p>Add what you’ve studied, built, and want to work on.</p></div></div>
    <div className="profile-grid">
      <form className="panel form-panel" onSubmit={save}>
        <section className="form-section"><div className="form-heading"><span className="stat-icon blue"><UserRound size={19} /></span><div><h2>About you</h2><p>These details introduce you in your email draft.</p></div></div>
          <div className="field-grid">{field('name', 'Full name', 'Your full name', 80, {required: true, autoComplete: 'name'})}{field('headline', 'Current role or headline', 'Your current role', 100)}{field('location', 'City', 'Your city', 75)}{field('targetRole', 'Target role', 'Role you want to apply for', 100)}{field('goal', 'I’m looking to…', 'Your outreach goal', 150)}</div>
          <label className="form-field"><span id="bio-label">Short bio <small>Optional</small></span><textarea aria-labelledby="bio-label" rows={3} value={form.bio} maxLength={700} onChange={event => setForm({...form, bio: event.target.value})} placeholder="Describe a recent project or what you enjoy building." /></label>
        </section>
        <section className="form-section"><div className="form-heading"><span className="stat-icon purple"><GraduationCap size={20} /></span><div><h2>Matching facts</h2><p>Separate entries with commas. These facts affect founder ranking.</p></div></div>
          <div className="field-grid">{field('education', 'Education', 'Your school or university', 1200)}{field('companies', 'Past employers', 'Companies you’ve worked for', 1200)}{field('skills', 'Skills', 'Technologies and strengths', 1200)}{field('interests', 'Product interests', 'Products and sectors you follow', 1200)}</div>
        </section>
        <section className="form-section">
          <div className="form-heading"><span className="stat-icon sky"><BriefcaseBusiness size={19} /></span><div><h2>Projects</h2><p>Review projects found in your CV or add your own. Drafts pick projects that fit the target role and company.</p></div></div>
          <div className="profile-projects">{form.projects.map((project, index) => <fieldset className="profile-project" key={index}>
            <legend>{project.title.trim() || 'New project'}</legend>
            <button type="button" className="icon-button remove-project" aria-label={`Remove project ${index + 1}`} onClick={() => setForm(previous => ({...previous, projects: previous.projects.filter((_, i) => i !== index)}))}><Trash2 size={16} /></button>
            <label className="form-field"><span>Project title</span><input value={project.title} maxLength={100} onChange={event => updateProject(index, {title: event.target.value})} required /></label>
            <label className="form-field"><span id={`project-description-${index}`}>What you built</span><textarea aria-labelledby={`project-description-${index}`} rows={3} value={project.summary} maxLength={500} onChange={event => updateProject(index, {summary: event.target.value})} /></label>
            <div className="field-grid"><label className="form-field"><span>Project skills</span><input value={project.skills} placeholder="Separate skills with commas" maxLength={1200} onChange={event => updateProject(index, {skills: event.target.value})} /></label><label className="form-field"><span>Project link <small>Optional</small></span><input value={project.url} inputMode="url" maxLength={400} onChange={event => updateProject(index, {url: event.target.value})} placeholder="Repository or live project URL" /></label></div>
          </fieldset>)}</div>
          {form.projects.length < 8 && <button type="button" className="button button-secondary add-project" onClick={() => setForm(previous => ({...previous, projects: [...previous.projects, {title: '', summary: '', skills: '', url: ''}]}))}><Plus size={16} /> Add project</button>}
        </section>
        <section className="form-section">
          <div className="form-heading"><span className="stat-icon mint"><Link2 size={19} /></span><div><h2>Public profile links</h2><p>Save the links you want to include in your email signature.</p></div></div>
          <div className="field-grid">{platforms.map(({key, label, placeholder}) => <label className="form-field" key={key}><span>{label} profile URL</span><input value={form.links[key]} inputMode="url" maxLength={400} onChange={event => setForm({...form, links: {...form.links, [key]: event.target.value}})} placeholder={placeholder} /></label>)}</div>
        </section>
        <div className="form-footer"><button className="button button-primary" type="submit" disabled={busy || uploading}><Save size={16} /> Save profile</button><button type="button" className="text-button" onClick={() => navigate('discover')}>View matches <ArrowRight size={15} /></button></div>
      </form>
      <aside className="profile-side"><section className="panel import-panel"><span className="stat-icon sky"><FileUp size={20} /></span><h2>Import a CV</h2><p>Extract projects, skills, background, and profile links from your résumé.</p>
        <input type="file" hidden ref={fileInput} accept=".pdf,.txt,application/pdf,text/plain" onChange={event => { extract(event.target.files[0]); event.target.value = ''; }} />
        <button className={`dropzone ${dragged ? 'dragged' : ''}`} onClick={() => fileInput.current.click()} disabled={uploading || busy} onDragOver={event => {event.preventDefault(); setDragged(true);}} onDragLeave={() => setDragged(false)} onDrop={event => {event.preventDefault(); setDragged(false); if (!busy) extract(event.dataTransfer.files[0]);}}><FileUp size={23} /><strong>{uploading ? 'Reading CV…' : 'Choose a file or drop it here'}</strong><small>Text-based PDF or TXT · up to 4 MB</small></button>
        {upload && <p role={upload.type === 'error' ? 'alert' : 'status'} className={`upload-result ${upload.type}`}>{upload.type === 'success' && <Check size={16} />}{upload.message}</p>}
      </section><section className="panel import-panel"><span className="stat-icon mint"><Fingerprint size={20} /></span><h2>Profile source</h2><p>{profile.source ?? 'Profile not saved yet'}</p><small>Your uploaded file is read in memory. Only the profile fields you save are stored.</small></section></aside>
    </div>
  </>;
}
