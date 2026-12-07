function webUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const input = value.trim();
    const url = new URL(input.includes('://') ? input : `https://${input}`);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !url.port ? url : null;
  } catch {
    return null;
  }
}

export function socialLink(value) {
  const url = webUrl(value);
  if (!url) return null;
  const host = url.hostname.replace(/^www\./, '').toLowerCase();
  const path = url.pathname.replace(/\/$/, '');
  const linkedin = /^\/in\/([\p{L}\p{N}_%-]+)$/iu.exec(path);
  if ((host === 'linkedin.com' || /^[a-z]{2}\.linkedin\.com$/.test(host)) && linkedin) {
    return {provider: 'linkedin', url: `https://www.linkedin.com/in/${linkedin[1]}`};
  }
  const handle = /^\/([a-z\d_][a-z\d_-]{0,38})$/i.exec(path)?.[1];
  if (!handle) return null;
  if (host === 'github.com' && /^[a-z\d](?:[a-z\d-]{0,37}[a-z\d])?$/i.test(handle) && !/^(about|apps|collections|contact|enterprise|events|explore|features|issues|login|marketplace|new|notifications|orgs|pricing|pulls|search|settings|signup|sponsors|topics|trending)$/i.test(handle)) {
    return {provider: 'github', url: `https://github.com/${handle}`};
  }
  if (['x.com', 'twitter.com'].includes(host) && /^[a-z\d_]{1,15}$/i.test(handle) && !/^(compose|explore|home|i|intent|login|messages|search|settings|signup|share)$/i.test(handle)) {
    return {provider: 'x', url: `https://x.com/${handle}`};
  }
  return null;
}

export function projectLink(value) {
  const url = webUrl(value);
  if (!url || !url.hostname.includes('.')) return '';
  url.hash = '';
  return url.href;
}
