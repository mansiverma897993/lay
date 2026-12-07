import { normalize } from './matching.js';
import { projectLink, socialLink } from './profile-links.js';

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function plain(value, max, label, required = false, oneLine = true) {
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

export function validateProfile(input, previous) {
  return {
    name: plain(input.name, 80, 'name', true), headline: plain(input.headline, 100, 'headline'),
    location: plain(input.location, 75, 'city'), goal: plain(input.goal, 150, 'outreach goal'),
    bio: plain(input.bio, 700, 'background', false, false),
    education: list(input.education, 'schools'), companies: list(input.companies, 'past employers'),
    skills: list(input.skills, 'skills'), interests: list(input.interests, 'interests'),
    targetRole: plain(input.targetRole ?? previous.targetRole, 100, 'target role'),
    projects: saveProjects(input.projects ?? previous.projects), links: saveLinks(input.links ?? previous.links),
    source: input.source === 'CV + manual review' ? input.source : 'Manual profile',
  };
}
