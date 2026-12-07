import { Resolver } from 'node:dns/promises';
import { readFile } from 'node:fs/promises';

const directory = JSON.parse(await readFile(new URL('../data/startups.json', import.meta.url), 'utf8'));
const resolver = new Resolver({timeout: 3000, tries: 2});
const rows = await Promise.all(directory.map(async company => {
  try {
    const records = await resolver.resolveMx(company.domain);
    const hosts = records.filter(record => record.exchange && record.exchange !== '.');
    return {company: company.company, domain: company.domain, mx: hosts.length || 'null MX', result: hosts.length ? 'Domain advertises mail routing' : 'Domain declines mail'};
  } catch (error) {
    return {company: company.company, domain: company.domain, mx: '—', result: error.code ?? 'Unknown DNS error'};
  }
}));
console.table(rows);
console.log('MX checks describe domain routing. Mailbox verification and sends were outside this check.');
