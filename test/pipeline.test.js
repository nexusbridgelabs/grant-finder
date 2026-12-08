// End to end with the mock model and stubbed sources: purpose -> brief -> discovery ->
// ranking -> selection -> vault -> draft -> polish -> review -> approve -> package.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Store } from '../src/store.js';
import { MockProvider } from '../src/llm/mock.js';
import { GrantFinder } from '../src/service.js';
import { createServer } from '../src/server.js';
import { CodexProvider } from '../src/llm/codex.js';
import { stubDiscovery } from './fixtures.js';

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gf-test-'));
  const llm = new MockProvider();
  const gf = new GrantFinder({
    store: new Store(dir), llm, dataDir: dir, discoveryDeps: stubDiscovery,
    fetchPage: async () => '<html><body><h1>Community Robotics Fund</h1><p>Grants up to $25,000 for school robotics.</p></body></html>',
  });
  return { gf, llm, dir };
}

test('full campaign pipeline for the Grove', async () => {
  const { gf, llm, dir } = setup();
  const seeded = await gf.seed();
  assert.equal(seeded.length, 2);
  assert.equal((await gf.seed()).length, 0, 'seeding twice adds nothing');

  const grove = seeded.find((c) => /Grove/.test(c.purpose));
  assert.equal(grove.brief.location.county, 'San Bernardino');
  await gf.startCampaign(grove.id);
  let view = gf.campaignView(grove.id);
  assert.equal(view.campaign.status, 'ranked');
  assert.ok(view.ranked.length >= 3);
  assert.ok(!view.ranked.some((r) => /Expired/.test(r.opportunity.title)), 'past deadlines are dropped');
  assert.ok(llm.calls.some((c) => c.task === 'match-score'));
  const top = view.ranked[0];
  assert.equal(top.eligibility.status, 'eligible');
  assert.match(top.opportunity.title, /Robotics/);

  // Add a funder page by URL.
  const web = await gf.addOpportunityUrl(grove.id, 'https://example.org/robotics-fund');
  assert.equal(web.source, 'web');
  assert.ok(gf.getCampaign(grove.id).opportunityIds.includes(web.id));

  // Pick the top grant.
  const [app] = gf.selectOpportunities(grove.id, [top.oppId]);
  assert.ok(app);
  assert.equal(gf.selectOpportunities(grove.id, [top.oppId]).length, 0, 'no duplicate applications');

  // Drafting only uses confirmed facts.
  const pid = grove.profileId;
  gf.addFact(pid, { label: 'Students served', value: '112 students in grades 9 to 12' });
  const prof = gf.getProfile(pid);
  for (const f of prof.facts) gf.confirmFact(pid, f.id, 'Justin');
  gf.addSample(pid, { title: 'Newsletter', text: 'Our kids build things every Friday. We keep it hands-on and we keep it fun.' });

  let av = await gf.draft(app.id);
  assert.equal(av.application.status, 'in_review');
  assert.equal(av.application.mode, 'draft');
  assert.ok(av.application.sections.every((s) => s.text.length > 0));
  assert.ok(av.application.sections[0].citedFactIds.length > 0);
  assert.equal(av.checklist.ready, false, 'not ready before approval');

  // Edit a section with a number that is not in the vault: fact check must flag it.
  const sec = av.application.sections[0].heading;
  gf.updateApplication(app.id, { sections: [{ heading: sec, text: 'We serve 112 students — and 900 families.' }] });
  av = await gf.polishSection(app.id, sec);
  const s0 = av.application.sections.find((s) => s.heading === sec);
  assert.ok(!s0.text.includes('—'));
  assert.ok(s0.issues.some((i) => i.rule === 'unsupported-number' && /900/.test(i.detail)));
  assert.equal(av.checklist.items.find((i) => i.id === 'facts').ok, false);

  // Fix it, approve, export.
  gf.updateApplication(app.id, { sections: [{ heading: sec, text: 'We serve 112 students in grades 9 to 12.' }] });
  await gf.polishSection(app.id, sec);
  av = gf.approve(app.id, 'Justin');
  assert.equal(av.application.approvedBy, 'Justin');
  const failing = av.checklist.items.filter((i) => i.blocking && !i.ok).map((i) => i.id);
  assert.deepEqual(failing, [], `blocking items still open: ${failing.join(', ')}`);
  assert.equal(av.checklist.ready, true);
  assert.equal(gf.store.get('applications', app.id).status, 'ready');

  // Editing after approval clears it.
  gf.updateApplication(app.id, { sections: [{ heading: sec, text: 'We serve 112 students in grades 9 to 12 in Redlands.' }] });
  assert.equal(gf.store.get('applications', app.id).approvedBy, null);
  gf.approve(app.id, 'Justin');

  const pkg = gf.exportPackage(app.id);
  assert.ok(pkg.files.includes('portal-fields.txt'));
  for (const f of pkg.files) assert.ok(fs.existsSync(path.join(pkg.dir, f)));
  const md = fs.readFileSync(path.join(pkg.dir, 'application.md'), 'utf8');
  assert.match(md, /112 students/);
  assert.ok(!md.includes('—'));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('solar campaign compares entity scenarios', async () => {
  const { gf, dir } = setup();
  const [, solar] = await gf.seed();
  await gf.startCampaign(solar.id);
  const v = gf.campaignView(solar.id);
  assert.deepEqual(Object.keys(v.scenarios), ['individual', 'small_business', 'fiscal_sponsor']);
  assert.ok(v.scenarios.small_business.eligible > v.scenarios.individual.eligible, 'a company unlocks more than an individual');
  gf.updateCampaign(solar.id, { scenario: 'small_business' });
  const v2 = gf.campaignView(solar.id);
  assert.equal(v2.ranked[0].eligibility.status, 'eligible');
  assert.match(v2.ranked[0].opportunity.title, /Solar|Clean Energy/);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('NIH-style restricted funder gets assist-only mode', async () => {
  const { gf, llm, dir } = setup();
  const c = await gf.createCampaign({ purpose: 'grants for biomedical research training', profileId: gf.createProfile({ name: 'Lab' }).id });
  await gf.startCampaign(c.id);
  const nih = gf.campaignView(c.id).ranked.find((r) => /NIH|National Institutes/.test(r.opportunity.funder));
  assert.equal(nih.aiPolicy.level, 'restricted');
  const [app] = gf.selectOpportunities(c.id, [nih.oppId]);
  const before = llm.calls.filter((x) => x.task === 'draft').length;
  const av = await gf.draft(app.id);
  assert.equal(av.application.mode, 'assist-only');
  assert.equal(llm.calls.filter((x) => x.task === 'draft').length, before, 'no model drafting');
  assert.ok(av.application.sections.every((s) => s.text === ''));
  fs.rmSync(dir, { recursive: true, force: true });
});

test('HTTP API serves the app and JSON', async () => {
  const { gf, dir } = setup();
  const server = createServer(gf).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const html = await (await fetch(base + '/')).text();
    assert.match(html, /Grant Finder/);
    const created = await (await fetch(base + '/api/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ purpose: 'grants related to animal rescue' }) })).json();
    assert.ok(created.id);
    const view = await (await fetch(`${base}/api/campaigns/${created.id}`)).json();
    assert.equal(view.campaign.brief.mode, 'explore');
    const bad = await fetch(base + '/api/campaigns', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    assert.equal(bad.status, 400);
    assert.equal((await fetch(base + '/../package.json')).status, 404);
    assert.equal((await fetch(base + '/api/campaigns/nope')).status, 404);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('Codex adapter builds the expected command line', () => {
  const p = new CodexProvider({ bin: 'codex', model: 'some-model', timeoutMs: 1000 });
  assert.deepEqual(p.buildArgs('/tmp/out.txt'), ['exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'read-only', '-o', '/tmp/out.txt', '-m', 'some-model', '-']);
  assert.ok(!new CodexProvider({ bin: 'codex', model: '', timeoutMs: 1 }).buildArgs('x').includes('-m'));
});

test('Codex adapter reports a missing CLI clearly', async () => {
  const p = new CodexProvider({ bin: 'definitely-not-codex-gf', model: '', timeoutMs: 5000 });
  await assert.rejects(p.complete('hi'), /Could not find the Codex CLI|exited with code/);
});

test('dashboard lists and deletes cascade correctly', async () => {
  const { gf, dir } = setup();
  const [grove] = await gf.seed();
  await gf.startCampaign(grove.id);
  const top = gf.campaignView(grove.id).ranked[0];
  const [app] = gf.selectOpportunities(grove.id, [top.oppId]);
  const camps = gf.listCampaigns();
  assert.equal(camps.find((c) => c.id === grove.id).counts.applications, 1);
  assert.equal(camps[0].log, undefined, 'list omits the search log');
  const apps = gf.listApplications();
  assert.equal(apps[0].id, app.id);
  assert.ok(apps[0].checklist.total > 0);
  gf.deleteApplication(app.id);
  assert.equal(gf.getCampaign(grove.id).selected.length, 0);
  const [again] = gf.selectOpportunities(grove.id, [top.oppId]);
  gf.deleteProfile(grove.profileId);
  assert.equal(gf.getCampaign(grove.id).profileId, null);
  gf.deleteCampaign(grove.id);
  assert.equal(gf.store.get('applications', again.id), null);
  fs.rmSync(dir, { recursive: true, force: true });
});
