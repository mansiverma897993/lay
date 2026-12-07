import { normalize } from './matching.js';
import { projectLink, socialLink } from './profile-links.js';

const vocabulary = [
  'API design', 'Backend engineering', 'JavaScript', 'TypeScript', 'React', 'Python', 'SQL', 'GraphQL', 'Testing', 'DevOps',
  'Distributed systems', 'Machine learning', 'NLP', 'Data analysis', 'Data engineering', 'Node.js', 'PostgreSQL', 'Git', 'Docker',
  'Kubernetes', 'Go', 'Java', 'C++', 'FastAPI', 'Next.js', 'Flask', 'Express', 'HTML', 'CSS', 'Tailwind CSS', 'Accessibility',
  'Pandas', 'PyTorch', 'React Native', 'Flutter', 'Kotlin', 'Swift', 'CI/CD', 'AWS', 'Terraform', 'LLM', 'Redis', 'MongoDB', 'SQLite',
];
const interestVocabulary = ['Developer tools', 'Open source', 'Applied AI', 'Indian languages', 'Fintech', 'Payments', 'Cloud infrastructure', 'B2B SaaS', 'Investing', 'Experimentation'];
const colleges = ['BITS Pilani', 'IIT Roorkee', 'Indian School of Business', 'NSUT', 'Delhi College of Engineering'];
const sections = /^(education|work experience|experience|employment|professional experience|technical skills|skills|interests|activities|(?:(?:selected|technical|featured|personal|academic|key|software|relevant)\s+)?projects?(?:\s+(?:experience|highlights))?|certifications|awards|summary|professional summary|publications|languages|objective|achievements|links|contact|profiles|positions of responsibility|coursework|volunteer experience)\s*:?\s*$/i;
const displayedUrl = /(?:https?:\/\/[^\s<>()\[\]"|]+|(?<![\p{L}\p{N}.@_-])(?:www\.|[a-z]{2}\.)?(?:linkedin\.com|github\.com|twitter\.com|x\.com)\/[^\s<>()\[\]"|]+)/giu;
const bullet = /^(?:[•●▪◦‣·]|[-*–—]\s|\d+[.)]\s)\s*/;
const action = /^(?:built|developed|designed|created|implemented|used|deployed|integrated|automated|managed|applied|optimized|engineered|improved|worked|led|contributed|collaborated|reduced|increased|enabled|tested|trained|achieved|wrote|shipped|supported|maintained|a|an|the)\b/i;

function urlsIn(text) {
  return (text.match(displayedUrl) ?? []).map(value => value.replace(/[.,;:!?]+$/, ''));
}

function contains(text, word) {
  const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^\\p{L}\\p{N}])${literal}(?![\\p{L}\\p{N}])`, 'iu').test(text);
}

function dedupe(values) {
  const unique = new Map();
  for (const value of values) if (!unique.has(normalize(value))) unique.set(normalize(value), value);
  return [...unique.values()].slice(0, 14);
}

function projectFacts(rows) {
  const projects = [];
  let current;
  for (const row of rows) {
    const urls = urlsIn(row);
    const content = row.replace(displayedUrl, '').replace(bullet, '').replace(/\*\*/g, '').trim().replace(/\s*[|·]\s*$/, '');
    const [label, ...details] = content.split(/\s+(?:\||[–—-])\s+|:\s+/);
    const tail = details.join(' ').trim();
    const isTitle = label && label.length <= 95 && !action.test(label) && !/^(?:tech\s*stack|technologies|stack|tools|repository|demo|github|live link|website)$/i.test(label) && !/[.!?;]$/.test(label) && label.split(/\s+/).length <= 9;
    if (isTitle && (!bullet.test(row) || !current || tail)) {
      if (projects.length === 8) break;
      current = {title: label.trim(), lines: tail ? [tail] : [], url: ''};
      projects.push(current);
    } else if (current && content && !/^(?:repository|demo|github|live link|website)\s*:?$/i.test(content)) {
      current.lines.push(content);
    }
    if (current && !current.url) current.url = urls.filter(value => !socialLink(value)).map(projectLink).find(Boolean) ?? '';
  }
  return projects.map(({title, lines, url}) => {
    const stack = dedupe(vocabulary.filter(skill => contains(`${title}\n${lines.join('\n')}`, skill)));
    const isStack = line => /^(?:tech\s*stack|technologies|stack|tools)\s*:/i.test(line)
      || (line.split(/\s+/).length <= 12 && stack.filter(skill => contains(line, skill)).length >= 2 && !action.test(line));
    const notes = lines.filter(line => !isStack(line)).map(line => /[.!?]$/.test(line) ? line : `${line}.`).join(' ');
    const summary = notes.length > 500 ? `${notes.slice(0, 499).replace(/\s+\S*$/, '')}…` : notes;
    return {title, summary, skills: stack, url};
  });
}

export function extractFacts(text, knownEmployers = [], annotations = []) {
  const bySection = {};
  let section = '';
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (const line of lines) {
    const match = sections.exec(line);
    if (match) section = match[1].toLowerCase();
    else if (section) (bySection[section] ??= []).push(line);
  }
  const collect = name => Object.entries(bySection).filter(([key]) => name.test(key)).flatMap(([, rows]) => rows);
  const educationLines = collect(/^education$/);
  const experience = collect(/experience|employment/).join('\n');
  const skills = collect(/skills/).join(' ');
  const interests = [...collect(/interests|activities/), ...collect(/projects/)].join(' ');
  const first = lines[0] ?? '';
  const name = /^[\p{L}][\p{L}\p{M}.'’ -]{2,65}$/u.test(first) && first.split(/\s+/).length >= 2 && first.split(/\s+/).length <= 5 && !/resume|curriculum|engineer|developer|profile/i.test(first) ? first : '';
  const links = {};
  for (const candidate of [...annotations.map(item => item.url), ...urlsIn(text)]) {
    const link = socialLink(candidate);
    if (link && !links[link.provider]) links[link.provider] = link.url;
  }
  const portfolioLine = lines.find(line => /^portfolio\b/i.test(line) && urlsIn(line).length);
  const portfolio = annotations.find(item => /\bportfolio\b/i.test(item.label))?.url ?? (portfolioLine ? urlsIn(portfolioLine)[0] : '');
  if (portfolio && projectLink(portfolio) && !socialLink(portfolio)) links.portfolio = projectLink(portfolio);
  return {
    name,
    education: dedupe([...colleges.filter(college => contains(text, college)), ...educationLines.filter(line => /university|institute|college|school/i.test(line)).map(line => line.split(/\s[|–—]\s/)[0].slice(0, 100))]),
    companies: dedupe(knownEmployers.filter(company => contains(experience, company))),
    skills: dedupe(vocabulary.filter(skill => contains(skills || text, skill))),
    interests: dedupe(interestVocabulary.filter(interest => contains(interests, interest))),
    projects: projectFacts(collect(/projects?/)),
    links,
  };
}

export async function parseResume(buffer, type) {
  if (type === 'text/plain') return {text: new TextDecoder().decode(buffer).slice(0, 60_000), links: []};
  if (!buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))) throw new Error('Choose a valid PDF or plain text CV.');
  // PDF.js loads the worker dynamically. Import it explicitly so Vercel bundles it.
  await import('pdfjs-dist/legacy/build/pdf.worker.mjs');
  const {getDocument} = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loading = getDocument({data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: false, verbosity: 0});
  try {
    const pdf = await loading.promise;
    if (pdf.numPages > 12) throw new Error('Use a CV with 12 pages or fewer.');
    let result = '';
    const links = [];
    for (let index = 1; index <= pdf.numPages; index++) {
      const page = await pdf.getPage(index);
      const content = await page.getTextContent();
      const annotations = await page.getAnnotations({intent: 'display'});
      for (const link of annotations) {
        if (link.subtype !== 'Link' || typeof link.url !== 'string') continue;
        const [left, bottom, right, top] = link.rect ?? [];
        const labels = content.items.filter(item => 'str' in item && item.transform[4] < right && item.transform[4] + item.width > left
          && item.transform[5] >= bottom - 3 && item.transform[5] <= top + 3);
        links.push({url: link.url, label: labels.map(item => item.str).join(' ')});
      }
      let lastY;
      for (const item of content.items) {
        if (!('str' in item)) continue;
        const y = item.transform[5];
        if (lastY !== undefined && Math.abs(y - lastY) > 3 && !result.endsWith('\n')) result += '\n';
        result += item.str + (item.hasEOL ? '\n' : ' ');
        lastY = y;
      }
      result += '\n';
      page.cleanup();
    }
    return {text: result.slice(0, 60_000), links};
  } finally {
    await loading.destroy();
  }
}
