// Local web server: JSON API under /api and the app under /. Binds to 127.0.0.1 only.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { Store } from './store.js';
import { createLLM } from './llm/adapter.js';
import { GrantFinder } from './service.js';

const TYPES = { '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json' };

export function createServer(gf, { publicDir = path.join(config.root, 'public') } = {}) {
  const routes = [];
  const on = (method, pattern, fn) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), fn });
  const background = (p) => p.catch((err) => console.error(err));

  on('GET', '/api/meta', () => gf.meta());
  on('POST', '/api/seed', () => gf.seed());

  on('GET', '/api/profiles', () => gf.store.list('profiles'));
  on('POST', '/api/profiles', (_, b) => gf.createProfile(b));
  on('GET', '/api/profiles/:id', (p) => gf.getProfile(p.id));
  on('POST', '/api/profiles/:id/facts', (p, b) => gf.addFact(p.id, b));
  on('PATCH', '/api/profiles/:id/facts/:fid', (p, b) => gf.editFact(p.id, p.fid, b));
  on('POST', '/api/profiles/:id/facts/:fid/confirm', (p, b) => gf.confirmFact(p.id, p.fid, b.confirmedBy));
  on('DELETE', '/api/profiles/:id/facts/:fid', (p) => gf.deleteFact(p.id, p.fid));
  on('POST', '/api/profiles/:id/samples', (p, b) => gf.addSample(p.id, b));
  on('DELETE', '/api/profiles/:id/samples/:sid', (p) => gf.deleteSample(p.id, p.sid));
  on('POST', '/api/profiles/:id/library', (p, b) => gf.addLibrary(p.id, b));

  on('GET', '/api/campaigns', () => gf.listCampaigns());
  on('DELETE', '/api/campaigns/:id', (p) => gf.deleteCampaign(p.id));
  on('GET', '/api/applications', () => gf.listApplications());
  on('DELETE', '/api/applications/:id', (p) => gf.deleteApplication(p.id));
  on('PATCH', '/api/profiles/:id', (p, b) => gf.updateProfileInfo(p.id, b));
  on('DELETE', '/api/profiles/:id', (p) => gf.deleteProfile(p.id));
  on('POST', '/api/campaigns', (_, b) => gf.createCampaign(b));
  on('GET', '/api/campaigns/:id', (p) => gf.campaignView(p.id));
  on('PATCH', '/api/campaigns/:id', (p, b) => { gf.updateCampaign(p.id, b); return gf.campaignView(p.id); });
  on('POST', '/api/campaigns/:id/start', (p) => { gf.getCampaign(p.id); background(gf.startCampaign(p.id)); return { started: true }; });
  on('POST', '/api/campaigns/:id/opportunities', (p, b) => gf.addOpportunityUrl(p.id, b.url));
  on('POST', '/api/campaigns/:id/select', (p, b) => gf.selectOpportunities(p.id, b.oppIds || []));
  on('PATCH', '/api/opportunities/:id', (p, b) => gf.setOpportunityAiPolicy(p.id, b.aiPolicyOverride));

  on('GET', '/api/applications/:id', (p) => gf.applicationView(p.id));
  on('PATCH', '/api/applications/:id', (p, b) => gf.updateApplication(p.id, b));
  on('POST', '/api/applications/:id/draft', (p) => { gf.ctx(p.id); background(gf.draft(p.id)); return { started: true }; });
  on('POST', '/api/applications/:id/polish', (p, b) => gf.polishSection(p.id, b.heading, { useModel: b.useModel !== false }));
  on('POST', '/api/applications/:id/approve', (p, b) => gf.approve(p.id, b.name));
  on('POST', '/api/applications/:id/export', (p) => gf.exportPackage(p.id));
  on('GET', '/api/applications/:id/export/:file', (p) => ({ __file: gf.exportFile(p.id, p.file) }));

  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) {
        const route = routes.find((r) => r.method === req.method && r.re.test(url.pathname));
        if (!route) return send(res, 404, { error: 'No such endpoint' });
        let body = {};
        if (['POST', 'PATCH'].includes(req.method)) {
          const raw = await readBody(req);
          body = raw ? JSON.parse(raw) : {};
        }
        const params = Object.fromEntries(Object.entries(route.re.exec(url.pathname).groups || {}).map(([k, v]) => [k, decodeURIComponent(v)]));
        const out = await route.fn(params, body, url.searchParams);
        if (out?.__file) {
          res.writeHead(200, { 'Content-Type': TYPES[path.extname(out.__file)] || 'application/octet-stream', 'Content-Disposition': `inline; filename="${path.basename(out.__file)}"` });
          return fs.createReadStream(out.__file).pipe(res);
        }
        return send(res, 200, out ?? { ok: true });
      }
      const file = path.normalize(path.join(publicDir, url.pathname === '/' ? 'index.html' : url.pathname));
      if (!file.startsWith(publicDir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    } catch (err) {
      send(res, err.status || 500, { error: err.message });
    }
  });
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 5e6) reject(Object.assign(new Error('Body too large'), { status: 413 })); });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function send(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const store = new Store(config.dataDir);
  const llm = createLLM(config);
  const gf = new GrantFinder({ store, llm, dataDir: config.dataDir });
  // Anything left "running" from a previous session was interrupted.
  for (const c of store.list('campaigns')) if (c.status === 'running') store.patch('campaigns', c.id, { status: 'error', errors: ['Interrupted when the app stopped. Start it again.'] });
  for (const a of store.list('applications')) if (a.status === 'drafting') store.patch('applications', a.id, { status: 'error', error: 'Interrupted when the app stopped. Draft again.' });
  createServer(gf).listen(config.port, '127.0.0.1', () => {
    console.log(`Grant Finder running at http://localhost:${config.port}  (model: ${llm.name})`);
  });
}
