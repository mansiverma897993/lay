const aliases = new Map([
  ['apis', 'api design'], ['api', 'api design'], ['rest', 'api design'], ['rest api', 'api design'], ['rest apis', 'api design'],
  ['backend', 'backend engineering'], ['back end', 'backend engineering'], ['node.js', 'backend engineering'], ['nodejs', 'backend engineering'],
  ['js', 'javascript'], ['ts', 'typescript'], ['react.js', 'react'], ['reactjs', 'react'], ['postgresql', 'sql'], ['postgres', 'sql'],
  ['ml', 'machine learning'], ['artificial intelligence', 'applied ai'], ['ai', 'applied ai'], ['nlp', 'nlp'],
  ['devtools', 'developer tools'], ['developer tooling', 'developer tools'], ['open-source', 'open source'],
  ['saas', 'b2b saas'], ['bangalore', 'bengaluru'], ['new delhi', 'delhi'],
  ['bits pilani', 'bits pilani'], ['birla institute of technology and science pilani', 'bits pilani'],
  ['indian institute of technology roorkee', 'iit roorkee'], ['yahoo!', 'yahoo'],
]);

export function normalize(text) {
  const key = text.toLowerCase().trim().replace(/\s+/g, ' ');
  return aliases.get(key) ?? key;
}

export const emptyProfile = {name: '', headline: '', location: '', targetRole: '', goal: '', bio: '', education: [], companies: [], skills: [], interests: [], projects: [], links: {linkedin: '', github: '', x: '', portfolio: ''}, source: null};

function overlap(left, right) {
  const terms = new Set(left.map(normalize));
  return right.filter(value => terms.has(normalize(value)));
}

export function match(profile, founder) {
  const skills = overlap(profile.skills, founder.skills);
  const topics = overlap(profile.interests, founder.topics);
  const education = overlap(profile.education, founder.education);
  const companies = overlap(profile.companies, founder.companies);
  const city = Boolean(profile.location && normalize(profile.location) === normalize(founder.city));
  const signals = [
    {kind: 'education', label: 'Shared education', values: education, points: education.length ? 14 : 0},
    {kind: 'experience', label: 'Shared past employer', values: companies, points: companies.length ? 12 : 0},
    {kind: 'skill', label: 'Relevant skills', values: skills, points: Math.min(skills.length * 11, 44)},
    {kind: 'interest', label: 'Product interests', values: topics, points: Math.min(topics.length * 9, 18)},
    {kind: 'location', label: 'Same city', values: city ? [founder.city] : [], points: city ? 12 : 0},
  ].filter(signal => signal.points > 0);
  return {...founder, score: signals.reduce((sum, signal) => sum + signal.points, 0), signals};
}

export function rank(profile, founders) {
  return founders.map(founder => match(profile, founder)).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'en'));
}

function period(text) {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

const roleSkills = [
  [/full[\s-]?stack/i, ['API design', 'Backend engineering', 'JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL', 'HTML', 'CSS']],
  [/backend|back.end|platform|infrastructure/i, ['API design', 'Backend engineering', 'Python', 'Node.js', 'SQL', 'Go', 'Java', 'Docker', 'Kubernetes', 'Distributed systems']],
  [/frontend|front.end|web|ui\b/i, ['React', 'JavaScript', 'TypeScript', 'Next.js', 'HTML', 'CSS', 'Accessibility', 'Tailwind CSS']],
  [/\bai\b|data|machine learning|\bml\b/i, ['Python', 'Machine learning', 'NLP', 'Pandas', 'PyTorch', 'SQL', 'Data pipeline', 'Data analysis', 'LLM']],
  [/mobile|android|ios/i, ['React Native', 'Flutter', 'Kotlin', 'Swift']],
  [/devops|\bsre\b|cloud/i, ['DevOps', 'Docker', 'Kubernetes', 'CI/CD', 'AWS', 'Terraform', 'Distributed systems']],
];

const stopWords = new Set(['the', 'and', 'for', 'with', 'intern', 'internship', 'engineer', 'engineering', 'developer', 'development', 'software', 'role', 'junior', 'senior', 'associate']);

function terms(text) {
  return (text.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? []).filter(term => term.length > 1 && !stopWords.has(term));
}

function relevantProjects(projects, founder, role) {
  const roleTags = [...new Set(roleSkills.filter(([pattern]) => pattern.test(role)).flatMap(([, skills]) => skills))];
  const ranked = projects.map(project => {
    const projectTerms = new Set(terms(`${project.title} ${project.summary} ${project.skills.join(' ')}`));
    const mentions = value => {
      const keywords = terms(value);
      return keywords.length > 0 && keywords.every(term => projectTerms.has(term));
    };
    const companyMatches = founder.skills.filter(skill => mentions(skill) || project.skills.some(value => normalize(value) === normalize(skill)));
    const roleMatches = roleTags.filter(mentions);
    const uniqueRoleTerms = [...new Set(terms(role))].filter(term => projectTerms.has(term));
    const topics = founder.topics.filter(mentions);
    const score = 5 * uniqueRoleTerms.length + 4 * companyMatches.length + 3 * roleMatches.length + 2 * topics.length;
    const reasons = [...new Set([...companyMatches, ...roleMatches, ...topics])].slice(0, 5);
    return {project, score, reasons};
  }).sort((a, b) => b.score - a.score);
  const relevant = ranked.filter(item => item.score > 0);
  return relevant.length ? relevant.slice(0, 2) : ranked.slice(0, 1);
}

function shortFact(text, maxWords) {
  const line = text.trim().replace(/\s+/g, ' ');
  const words = line.split(' ');
  if (words.length <= maxWords) return line && period(line);
  const stop = words.slice(0, maxWords).join(' ').match(/^(.*[.!?]) /)?.[1];
  return stop || `${words.slice(0, maxWords).join(' ').replace(/[,;:]$/, '')}…`;
}

export function draftEmail(profile, founder, targetRole = profile.targetRole) {
  const signal = founder.signals[0];
  const angle = signal?.values.slice(0, 2).join(' and ');
  const angleLine = {
    education: `I noticed we both have a connection to ${angle}.`,
    experience: `I noticed we've both spent time at ${angle}.`,
    skill: `My experience with ${angle} is what drew me to ${founder.company}.`,
    interest: `I'm interested in ${angle}, which is what led me to ${founder.company}.`,
    location: `I'm based in ${angle} and came across ${founder.company} while exploring teams here.`,
  }[signal?.kind];
  const headline = profile.headline.replace(/^(a|an)\s+/i, '').replace(/[.!?]+$/, '');
  const title = /^[A-Z]{2,}\b/.test(headline) ? headline : headline.charAt(0).toLowerCase() + headline.slice(1);
  const article = /^[aeiou]/i.test(title) || /^[FHLMNRSX][A-Z]{1,}\b/.test(title) ? 'an' : 'a';
  const intro = title ? `I'm ${profile.name}, ${article} ${title}.` : `I'm ${profile.name}.`;
  const role = targetRole?.replace(/[.!?]+$/, '').trim() || '';
  const selected = relevantProjects(profile.projects ?? [], founder, role);
  const subject = role ? `Interested in ${role} opportunities at ${founder.company}` : signal?.kind === 'education' || signal?.kind === 'experience'
    ? `${angle} connection at ${founder.company} · ${profile.name}` : `Engineering opportunities with ${founder.company} · ${profile.name}`;
  const intent = role ? `I'm reaching out about ${role} opportunities at ${founder.company}.` : `I'm exploring how I could contribute at ${founder.company}.`;
  const evidence = selected.map(({project}, index) => {
    const intro = index === 0 ? `One project I'd point to is ${project.title}.` : `I also worked on ${project.title}.`;
    const detail = shortFact(project.summary, 33).replace(/(^|[.!?]\s+)(Built|Developed|Designed|Created|Implemented|Used|Deployed|Integrated|Automated|Optimized|Worked|Led|Contributed|Improved|Wrote|Shipped)\b/g,
      (_, prefix, verb) => `${prefix}I ${verb.toLowerCase()}`) || (project.skills.length ? `The project used ${project.skills.slice(0, 3).join(', ')}.` : '');
    return [intro, detail].filter(Boolean).join(' ');
  });
  const background = evidence.join(' ') || shortFact(profile.bio, 36);
  const relevantSkills = overlap(selected.flatMap(({project}) => project.skills), founder.skills).slice(0, 2);
  const fit = relevantSkills.length ? `I'd be interested in bringing that hands-on experience with ${relevantSkills.join(' and ')} to your team.` : '';
  const goal = profile.goal ? `I'm looking to ${period(profile.goal.replace(/[.!?]+$/, ''))}` : '';
  const ask = 'Would you be open to a 15-minute conversation about your team’s priorities and where my background might be useful? If someone else on the team is the right person to ask, I’d appreciate a pointer.';
  const labels = {linkedin: 'LinkedIn', github: 'GitHub', x: 'X', portfolio: 'Portfolio'};
  const links = Object.entries(labels).filter(([key]) => profile.links?.[key]).map(([key, label]) => `${label}: ${profile.links[key]}`);
  const project = selected[0]?.project;
  if (project?.url) links.push(`${project.title}: ${project.url}`);
  const body = [
    `Hi ${founder.name.split(' ')[0]},`,
    [intro, intent, angleLine].filter(Boolean).join(' '),
    [`I'm especially interested in your work on ${founder.product}.`, background].filter(Boolean).join(' '),
    [fit, goal, ask].filter(Boolean).join(' '),
    ['Thanks,', profile.name, ...links].join('\n'),
  ].join('\n\n');
  return {
    subject: subject.replace(/[\r\n]+/g, ' ').slice(0, 160),
    body,
    evidence: {
      signal: signal ?? null, source: signal?.kind === 'education' || signal?.kind === 'experience' ? founder.founderSource : founder.companySource,
      targetRole: role, projects: selected.map(({project, reasons}) => ({title: project.title, reasons})), links: profile.links ?? {},
    },
  };
}
