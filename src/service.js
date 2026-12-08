// Application logic: ties the store, discovery, ranking, drafting and export together.
// The HTTP server is a thin layer over these functions, and the tests call them directly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from './store.js';
import { buildBrief, mergeBrief, scenariosFor } from './campaign/builder.js';
import { discover, opportunityFromUrl } from './discovery/index.js';
import { rank, scenarioSummary, llmMatchPass, DEFAULT_WEIGHTS, FACTOR_LABELS } from './ranking/score.js';
import { askJSON } from './llm/adapter.js';
import { newProfile, addFact, confirmFact, addSample, addLibraryAnswer } from './vault/vault.js';
import { draftApplication, polish, DEFAULT_SECTIONS } from './drafting/drafter.js';
import { reviewChecklist } from './review/checklist.js';
import { buildPackage, writePackage, draftDisclosure } from './export/package.js';
import { aiPolicyFor } from './ranking/aipolicy.js';
import { ENTITY_TYPES } from './campaign/entities.js';

const notFound = (what) => Object.assign(new Error(`${what} not found`), { status: 404 });
const now = () => new Date().toISOString();

export class GrantFinder {
  constructor({ store, llm, dataDir, discoveryDeps = {}, fetchPage }) {
    this.store = store;
    this.llm = llm;
    this.dataDir = dataDir;
    this.discoveryDeps = discoveryDeps;
    this.fetchPage = fetchPage;
  }

  meta() {
    return { provider: this.llm?.name || 'none', entityTypes: Object.fromEntries(Object.entries(ENTITY_TYPES).map(([k, v]) => [k, v.label])), factors: FACTOR_LABELS, defaultWeights: DEFAULT_WEIGHTS, defaultSections: DEFAULT_SECTIONS };
  }

  // ---- Profiles (evidence vault) ----
  createProfile(input) { return this.store.put('profiles', newProfile(input)); }
  getProfile(id) { return this.store.get('profiles', id) || (() => { throw notFound('Profile'); })(); }
  updateProfile(id, fn) { const p = this.getProfile(id); const r = fn(p); this.store.put('profiles', p); return r; }
  addFact(id, f) { return this.updateProfile(id, (p) => addFact(p, f)); }
  confirmFact(id, factId, by) { return this.updateProfile(id, (p) => confirmFact(p, factId, by)); }
  editFact(id, factId, changes) {
    return this.updateProfile(id, (p) => {
      const f = p.facts.find((x) => x.id === factId);
      if (!f) throw notFound('Fact');
      // Changing a value voids its confirmation.
      if (changes.value !== undefined && changes.value !== f.value) Object.assign(f, { value: changes.value, confirmed: false, confirmedBy: null, confirmedAt: null });
      if (changes.label !== undefined) f.label = changes.label;
      return f;
    });
  }
  deleteFact(id, factId) { return this.updateProfile(id, (p) => { p.facts = p.facts.filter((f) => f.id !== factId); return { ok: true }; }); }
  addSample(id, s) { return this.updateProfile(id, (p) => addSample(p, s)); }
  deleteSample(id, sid) { return this.updateProfile(id, (p) => { p.samples = p.samples.filter((s) => s.id !== sid); return { ok: true }; }); }
  addLibrary(id, a) { return this.updateProfile(id, (p) => addLibraryAnswer(p, a)); }

  // ---- Campaigns ----
  async createCampaign({ purpose, profileId = null }) {
    if (!purpose?.trim()) throw Object.assign(new Error('Purpose is required'), { status: 400 });
    const brief = await buildBrief(purpose, this.llm);
    return this.store.put('campaigns', {
      id: Store.id('camp'), purpose, profileId, brief, status: 'draft',
      weights: { ...DEFAULT_WEIGHTS }, scenario: brief.entityScenarios[0], sortBy: 'composite',
      relationship: {}, opportunityIds: [], selected: [], log: [], errors: [], createdAt: now(),
    });
  }

  getCampaign(id) { return this.store.get('campaigns', id) || (() => { throw notFound('Campaign'); })(); }

  updateCampaign(id, changes) {
    const c = this.getCampaign(id);
    const next = { ...changes };
    if (changes.brief) {
      next.brief = mergeBrief(c.brief, changes.brief);
      if (changes.brief.entityScenarios) next.brief.entityScenarios = changes.brief.entityScenarios;
      else if (changes.brief.entityType && changes.brief.entityType !== c.brief.entityType) next.brief.entityScenarios = scenariosFor(changes.brief.entityType);
      if (!next.brief.entityScenarios.includes(c.scenario)) next.scenario = next.brief.entityScenarios[0];
    }
    return this.store.patch('campaigns', id, next);
  }

  campaignView(id) {
    const c = this.getCampaign(id);
    const opps = c.opportunityIds.map((o) => this.store.get('opportunities', o)).filter(Boolean);
    const rows = rank(opps, c.brief, { weights: c.weights, scenario: c.scenario, relationship: c.relationship, sortBy: c.sortBy });
    const apps = this.store.list('applications').filter((a) => a.campaignId === id);
    return {
      campaign: c,
      profile: c.profileId ? this.store.get('profiles', c.profileId) : null,
      ranked: rows.map((r) => ({ ...r, opportunity: opps.find((o) => o.id === r.oppId), applicationId: apps.find((a) => a.oppId === r.oppId)?.id || null })),
      scenarios: scenarioSummary(opps, c.brief),
      applications: apps.map((a) => ({ id: a.id, oppId: a.oppId, status: a.status, title: this.store.get('opportunities', a.oppId)?.title })),
    };
  }

  // Run discovery and model scoring. Returns when done; the server calls it without awaiting.
  async startCampaign(id, { log } = {}) {
    const c = this.getCampaign(id);
    if (c.status === 'running') throw Object.assign(new Error('Campaign is already running'), { status: 409 });
    const lines = [];
    const say = (m) => { lines.push(`${now().slice(11, 19)} ${m}`); this.store.patch('campaigns', id, { log: [...lines] }); log?.(m); };
    this.store.patch('campaigns', id, { status: 'running', log: [], errors: [] });
    try {
      say(`Searching with: ${c.brief.keywords.slice(0, 8).join(', ')}`);
      const { opportunities, errors } = await discover(c.brief, { log: say, deps: this.discoveryDeps });
      say(`Found ${opportunities.length} open opportunities after removing duplicates and past deadlines.`);
      for (const o of opportunities) {
        const prev = this.store.get('opportunities', o.id);
        this.store.db.opportunities[o.id] = { ...prev, ...o, aiPolicyOverride: prev?.aiPolicyOverride };
      }
      this.store.save();
      const ids = [...new Set([...this.getCampaign(id).opportunityIds, ...opportunities.map((o) => o.id)])];
      this.store.patch('campaigns', id, { opportunityIds: ids });

      if (this.llm && opportunities.length) {
        say('Asking the model to judge fit and effort for the top candidates...');
        try {
          const prelim = rank(opportunities, c.brief, { weights: c.weights, scenario: c.scenario });
          const top = prelim.filter((r) => r.eligibility.status !== 'not_eligible').map((r) => opportunities.find((o) => o.id === r.oppId));
          const scores = await llmMatchPass(top, c.brief, this.llm, askJSON);
          for (const [oid, s] of Object.entries(scores)) Object.assign(this.store.db.opportunities[oid], s);
          this.store.save();
          say(`Model scored ${Object.keys(scores).length} opportunities.`);
        } catch (err) { errors.push(`Model scoring: ${err.message}`); }
      }
      this.store.patch('campaigns', id, { status: 'ranked', errors, lastRunAt: now() });
      say('Done. Review the ranking and pick the grants to pursue.');
    } catch (err) {
      this.store.patch('campaigns', id, { status: 'error', errors: [err.message] });
      say(`Failed: ${err.message}`);
    }
    return this.campaignView(id);
  }

  async addOpportunityUrl(id, url) {
    const c = this.getCampaign(id);
    const o = await opportunityFromUrl(url, this.llm, this.fetchPage);
    this.store.put('opportunities', o);
    this.store.patch('campaigns', id, { opportunityIds: [...new Set([...c.opportunityIds, o.id])] });
    return o;
  }

  setOpportunityAiPolicy(oppId, level) {
    if (level && !['allowed', 'disclose', 'restricted'].includes(level)) throw Object.assign(new Error('Bad AI policy level'), { status: 400 });
    return this.store.patch('opportunities', oppId, { aiPolicyOverride: level || null });
  }

  // ---- Applications ----
  selectOpportunities(id, oppIds) {
    const c = this.getCampaign(id);
    const existing = this.store.list('applications').filter((a) => a.campaignId === id);
    const created = [];
    for (const oppId of oppIds) {
      if (!c.opportunityIds.includes(oppId) || existing.some((a) => a.oppId === oppId)) continue;
      created.push(this.store.put('applications', {
        id: Store.id('app'), campaignId: id, oppId, scenario: c.scenario, status: 'selected',
        mode: null, sections: DEFAULT_SECTIONS.map((s) => ({ ...s, text: '', citedFactIds: [], issues: [] })),
        disclosure: '', approvedBy: null, approvedAt: null, createdAt: now(),
      }));
    }
    this.store.patch('campaigns', id, { selected: [...new Set([...c.selected, ...oppIds])] });
    return created;
  }

  ctx(appId) {
    const app = this.store.get('applications', appId);
    if (!app) throw notFound('Application');
    const c = this.getCampaign(app.campaignId);
    const opp = this.store.get('opportunities', app.oppId);
    const profile = c.profileId ? this.store.get('profiles', c.profileId) : null;
    return { app, c, opp, brief: c.brief, profile };
  }

  applicationView(appId) {
    const { app, c, opp, brief, profile } = this.ctx(appId);
    return { application: app, opportunity: opp, campaign: { id: c.id, purpose: c.purpose, brief }, profile, aiPolicy: aiPolicyFor(opp), checklist: reviewChecklist(app, { opp, brief, profile }) };
  }

  async draft(appId) {
    const { app, opp, brief, profile } = this.ctx(appId);
    if (!profile) throw Object.assign(new Error('Link an applicant profile to this campaign first: drafts can only use facts from the vault.'), { status: 400 });
    this.store.patch('applications', appId, { status: 'drafting' });
    try {
      const res = await draftApplication({ opp, brief, profile, sections: app.sections.map(({ heading, limitWords, prompt }) => ({ heading, limitWords, prompt })), llm: this.llm });
      const disclosure = res.aiPolicy.level === 'disclose' && !app.disclosure ? draftDisclosure({ mode: res.mode }) : app.disclosure;
      this.store.patch('applications', appId, { status: 'in_review', mode: res.mode, sections: res.sections, disclosure, approvedBy: null, approvedAt: null, draftedAt: now() });
    } catch (err) {
      this.store.patch('applications', appId, { status: 'error', error: err.message });
      throw err;
    }
    return this.applicationView(appId);
  }

  async polishSection(appId, heading, { useModel = true } = {}) {
    const { app, opp, profile } = this.ctx(appId);
    const s = app.sections.find((x) => x.heading === heading);
    if (!s) throw notFound('Section');
    const facts = (profile?.facts || []).filter((f) => f.confirmed);
    const restricted = aiPolicyFor(opp).level === 'restricted';
    const res = await polish(s.text, { opp, facts, samples: (profile?.samples || []).map((x) => x.text), llm: this.llm, useModel: useModel && !restricted });
    s.text = res.text; s.issues = res.issues;
    this.store.patch('applications', appId, { sections: app.sections, approvedBy: null, approvedAt: null });
    return this.applicationView(appId);
  }

  updateApplication(appId, { sections, disclosure, styleReviewed }) {
    const { app } = this.ctx(appId);
    const next = {};
    let changed = false;
    if (sections) {
      next.sections = app.sections.map((s) => {
        const u = sections.find((x) => x.heading === s.heading);
        if (u && u.text !== undefined && u.text !== s.text) { changed = true; return { ...s, text: u.text, issues: [] }; }
        return s;
      });
    }
    if (disclosure !== undefined && disclosure !== app.disclosure) { next.disclosure = disclosure; changed = true; }
    if (styleReviewed !== undefined) next.styleReviewed = Boolean(styleReviewed);
    // Any change to the content voids an earlier approval.
    if (changed) Object.assign(next, { approvedBy: null, approvedAt: null, status: app.status === 'ready' ? 'in_review' : app.status });
    this.store.patch('applications', appId, next);
    return this.applicationView(appId);
  }

  approve(appId, name) {
    if (!name?.trim()) throw Object.assign(new Error('Approver name is required'), { status: 400 });
    this.store.patch('applications', appId, { approvedBy: name.trim(), approvedAt: now() });
    const view = this.applicationView(appId);
    this.store.patch('applications', appId, { status: view.checklist.ready ? 'ready' : 'in_review' });
    return this.applicationView(appId);
  }

  exportPackage(appId) {
    const { app, opp, brief, profile } = this.ctx(appId);
    const checklist = reviewChecklist(app, { opp, brief, profile });
    const pkg = buildPackage({ app, opp, brief, profile, checklist });
    const dir = writePackage(pkg, path.join(this.dataDir, 'exports'));
    this.store.patch('applications', appId, { exportedAt: now(), exportDir: dir, status: checklist.ready ? 'ready' : app.status });
    return { dir, ready: checklist.ready, files: Object.keys(pkg.files) };
  }

  exportFile(appId, name) {
    const { app } = this.ctx(appId);
    if (!app.exportDir || !/^[\w.-]+$/.test(name)) throw notFound('Export file');
    const p = path.join(app.exportDir, name);
    if (!fs.existsSync(p)) throw notFound('Export file');
    return p;
  }

  // ---- Lists and housekeeping for the dashboard ----
  listCampaigns() {
    const apps = this.store.list('applications');
    return this.store.list('campaigns')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((c) => {
        const mine = apps.filter((a) => a.campaignId === c.id);
        return {
          ...c,
          log: undefined,
          counts: {
            opportunities: c.opportunityIds.length,
            applications: mine.length,
            ready: mine.filter((a) => a.status === 'ready').length,
          },
        };
      });
  }

  listApplications() {
    return this.store.list('applications').map((a) => {
      const opp = this.store.get('opportunities', a.oppId) || {};
      const c = this.store.get('campaigns', a.campaignId);
      let done = 0, total = 0;
      if (c && opp.id) {
        const cl = reviewChecklist(a, { opp, brief: c.brief, profile: c.profileId ? this.store.get('profiles', c.profileId) : null });
        total = cl.items.filter((i) => i.blocking).length;
        done = cl.items.filter((i) => i.blocking && i.ok).length;
      }
      return { id: a.id, campaignId: a.campaignId, campaignPurpose: c?.purpose, oppId: a.oppId, title: opp.title, funder: opp.funder, deadline: opp.deadline, status: a.status, mode: a.mode, checklist: { done, total }, updatedAt: a.updatedAt || a.createdAt };
    }).sort((x, y) => (x.deadline || '9999').localeCompare(y.deadline || '9999'));
  }

  deleteCampaign(id) {
    this.getCampaign(id);
    for (const a of this.store.list('applications')) if (a.campaignId === id) delete this.store.db.applications[a.id];
    this.store.remove('campaigns', id);
    return { ok: true };
  }

  deleteApplication(id) {
    const { app, c } = this.ctx(id);
    this.store.remove('applications', id);
    this.store.patch('campaigns', c.id, { selected: c.selected.filter((o) => o !== app.oppId) });
    return { ok: true };
  }

  deleteProfile(id) {
    this.getProfile(id);
    for (const c of this.store.list('campaigns')) if (c.profileId === id) this.store.patch('campaigns', c.id, { profileId: null });
    this.store.remove('profiles', id);
    return { ok: true };
  }

  updateProfileInfo(id, { name, entityType }) {
    return this.updateProfile(id, (p) => {
      if (name?.trim()) p.name = name.trim();
      if (entityType !== undefined) p.entityType = entityType || null;
      return p;
    });
  }

  // ---- Seeds: the two test campaigns ----
  async seed() {
    const file = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'seeds', 'campaigns.json');
    const seeds = JSON.parse(fs.readFileSync(file, 'utf8'));
    const out = [];
    for (const s of seeds) {
      if (this.store.list('campaigns').some((c) => c.purpose === s.purpose)) continue;
      const profile = this.createProfile(s.profile);
      for (const f of s.profile.facts || []) this.addFact(profile.id, f);
      const c = await this.createCampaign({ purpose: s.purpose, profileId: profile.id });
      out.push(this.updateCampaign(c.id, { brief: s.brief }));
    }
    return out;
  }
}
