import {
  api, esc, icon, busy, toast, drawer, modal, closeLayer, confirmDialog, emptyState, ring, money, awardRange,
  fmtDate, deadlineText, daysLeft, ago, local, shortName, ELIG, AI, APP_STATUS, CAMP_STATUS, SOURCE,
} from '../lib.js';
import { campaignStage } from './dashboard.js';

const CATEGORIES = {
  ED: 'Education', ST: 'Science and tech R&D', EN: 'Energy', ENV: 'Environment', NR: 'Natural resources',
  CD: 'Community development', HL: 'Health', AG: 'Agriculture', AR: 'Arts', HU: 'Humanities', ISS: 'Income security and social services', ELT: 'Employment and training',
};
const STEPS = ['Brief', 'Search', 'Pick grants', 'Draft', 'Package'];

export async function renderCampaign(ctx, id, tab) {
  const { page, meta } = ctx;
  const v = await api('GET', `/api/campaigns/${id}`);
  const { campaign: c } = v;
  sessionStorage.setItem('gf-last-camp', id);
  if (!tab) tab = c.status === 'draft' ? 'brief' : 'opportunities';
  const st = CAMP_STATUS[c.status] || CAMP_STATUS.draft;
  const stage = campaignStage({ ...c, counts: { applications: v.applications.length, ready: v.applications.filter((a) => a.status === 'ready').length } });
  const eligibleCount = v.ranked.filter((r) => r.eligibility.status !== 'not_eligible').length;

  page.innerHTML = `
  <div class="page-head">
    <div class="grow" style="min-width:260px">
      <div class="crumb"><a href="#/">Dashboard</a>${icon('chevron')}<span>Campaign</span></div>
      <h1>${esc(shortName(c))}</h1>
      <div class="sub"><span class="badge ${st.cls}">${c.status === 'running' ? icon('loader', 'spin') : ''}${st.label}</span>
        <span class="small">${esc(c.purpose)}</span>${c.lastRunAt ? `<span class="xs">· searched ${ago(c.lastRunAt)}</span>` : ''}</div>
    </div>
    <div class="row">
      <button class="btn icon ghost" id="del" title="Delete campaign" aria-label="Delete campaign">${icon('trash')}</button>
      <button class="btn primary" id="run" data-busy="Starting…" ${c.status === 'running' ? 'disabled' : ''}>${c.status === 'running' ? `${icon('loader', 'spin')}Searching…` : c.status === 'draft' ? `${icon('play')}Start campaign` : `${icon('refresh')}Search again`}</button>
    </div>
  </div>
  <div class="card pad" style="padding:14px 18px;margin-bottom:20px"><div class="steps">${STEPS.map((s, i) => `${i ? '<span class="step-line"></span>' : ''}<span class="step ${i + 1 < stage ? 'done' : i + 1 === stage ? 'now' : ''}"><span class="n">${i + 1 < stage ? icon('check') : i + 1}</span>${s}</span>`).join('')}</div></div>
  <nav class="tabs">
    <a href="#/campaign/${id}/brief" class="${tab === 'brief' ? 'on' : ''}">${icon('doc')}Brief</a>
    <a href="#/campaign/${id}/opportunities" class="${tab === 'opportunities' ? 'on' : ''}">${icon('target')}Opportunities<span class="count">${eligibleCount}</span></a>
    <a href="#/campaign/${id}/applications" class="${tab === 'applications' ? 'on' : ''}">${icon('edit')}Applications<span class="count">${v.applications.length}</span></a>
  </nav>
  <div id="tab"></div>`;

  document.getElementById('run').onclick = (e) => busy(e.currentTarget, async () => {
    if (window.__briefDirty) await window.__briefDirty();
    await api('POST', `/api/campaigns/${id}/start`);
    await ctx.refreshNav();
    location.hash = `#/campaign/${id}/opportunities`;
    if (tab === 'opportunities') ctx.rerender();
  });
  document.getElementById('del').onclick = async () => {
    if (!(await confirmDialog({ title: 'Delete this campaign?', message: 'Its ranked opportunities and application drafts will be removed. Applicant facts in the vault are kept.', confirm: 'Delete campaign', danger: true }))) return;
    await api('DELETE', `/api/campaigns/${id}`);
    toast('Campaign deleted.');
    await ctx.refreshNav();
    location.hash = '#/';
  };

  window.__briefDirty = null;
  const el = document.getElementById('tab');
  if (tab === 'brief') return briefTab(ctx, el, v, meta);
  if (tab === 'applications') return applicationsTab(ctx, el, v);
  return opportunitiesTab(ctx, el, v, meta);
}

// ---------------- Brief ----------------
async function briefTab(ctx, el, v, meta) {
  const { campaign: c } = v;
  const b = structuredClone(c.brief);
  const profiles = await api('GET', '/api/profiles');
  let profileId = c.profileId || '';
  let dirty = false;

  const cats = { ...CATEGORIES };
  (b.fundingCategories || []).forEach((k) => { if (!cats[k]) cats[k] = k; });

  el.innerHTML = `
  ${c.status === 'draft' ? `<div class="card tint pad row top" style="margin-bottom:20px;gap:14px">${icon('info')}<div class="grow small"><b>Check this brief, then start the campaign.</b> Grant Finder filled it in from your sentence. Fix anything wrong, add what's missing, and the search will use it.</div></div>` : ''}
  <div class="grid" style="grid-template-columns:minmax(0,1fr) 320px" id="brief-grid">
    <div class="stack">
      <div class="card"><div class="card-head"><h3>Applicant</h3></div><div class="card-body grid cols-2">
        <label class="field"><span>Applicant name</span><input class="input" data-k="applicantName" value="${esc(b.applicantName || '')}" placeholder="Who is applying?"></label>
        <label class="field"><span>Entity type</span><select class="select" data-k="entityType"><option value="">Not decided yet</option>${Object.entries(meta.entityTypes).map(([k, l]) => `<option value="${k}" ${b.entityType === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        <label class="field"><span>City</span><input class="input" data-k="location.city" value="${esc(b.location?.city || '')}"></label>
        <div class="grid cols-2" style="gap:12px">
          <label class="field"><span>County</span><input class="input" data-k="location.county" value="${esc(b.location?.county || '')}"></label>
          <label class="field"><span>State</span><input class="input" data-k="location.state" value="${esc(b.location?.state || '')}" maxlength="20"></label>
        </div>
      </div></div>

      <div class="card"><div class="card-head"><h3>Project</h3>
        <div class="seg" id="mode"><button data-m="project" class="${b.mode === 'project' ? 'on' : ''}">Defined project</button><button data-m="explore" class="${b.mode !== 'project' ? 'on' : ''}">Explore a field</button></div></div>
        <div class="card-body stack">
          <label class="field"><span>What will the money fund?</span><input class="input" data-k="project" value="${esc(b.project || '')}"></label>
          <label class="field"><span>Who benefits, and how many?</span><input class="input" data-k="beneficiaries" value="${esc(b.beneficiaries || '')}" placeholder="For example: 60 students in grades 9 to 12, 70% from low-income families"></label>
          <div class="grid cols-2">
            <label class="field"><span>Amount sought (USD)</span><input class="input" type="number" min="0" step="1000" data-k="amountSought" value="${esc(b.amountSought || '')}" placeholder="50000"></label>
            <label class="field"><span>Timeline</span><input class="input" data-k="timeline" value="${esc(b.timeline || '')}" placeholder="For example: fall 2027 to spring 2028"></label>
          </div>
        </div></div>

      <div class="card"><div class="card-head"><h3>Search</h3></div><div class="card-body stack">
        <div class="field"><span class="label">Keywords</span><div class="tag-input" id="kw"></div><span class="hint">Words funders would use. Press Enter or comma to add.</span></div>
        <div class="field"><span class="label">Federal funding categories</span><div class="chips" id="cats">${Object.entries(cats).map(([k, l]) => `<button class="chip ${b.fundingCategories?.includes(k) ? 'on' : ''}" data-cat="${k}">${esc(l)}</button>`).join('')}</div></div>
        <div class="field"><span class="label">Compare entity types</span><div class="chips" id="scen">${Object.entries(meta.entityTypes).map(([k, l]) => `<button class="chip ${b.entityScenarios?.includes(k) ? 'on' : ''}" data-s="${k}">${esc(l)}</button>`).join('')}</div>
          <span class="hint">The ranking shows how many grants and dollars each type unlocks.</span></div>
      </div></div>
    </div>

    <aside class="stack">
      <div class="card"><div class="card-head"><h3>Evidence vault</h3></div><div class="card-body stack sm">
        <p class="small muted">Drafts only use facts confirmed in the applicant's vault.</p>
        <select class="select" id="profile"><option value="">No applicant linked</option>${profiles.map((p) => `<option value="${p.id}" ${profileId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
        <div class="row">${profileId ? `<a class="btn sm" href="#/profile/${profileId}">${icon('vault')}Open vault</a>` : '<button class="btn sm" id="mkprof">' + icon('plus') + 'Create from this brief</button>'}</div>
      </div></div>
      ${b.followUpQuestions?.length ? `<div class="card"><div class="card-head"><h3>Worth answering</h3></div><div class="card-body"><ul class="checklist">${b.followUpQuestions.map((q) => `<li class="adv"><span class="ci">${icon('info')}</span><span>${esc(q)}</span></li>`).join('')}</ul></div></div>` : ''}
      ${b.neededEvidence?.length ? `<div class="card"><div class="card-head"><h3>Evidence you'll need</h3></div><div class="card-body"><ul class="checklist">${b.neededEvidence.map((q) => `<li><span class="ci" style="background:var(--surface-2);color:var(--muted)">${icon('file')}</span><span class="small">${esc(q)}</span></li>`).join('')}</ul></div></div>` : ''}
      ${b.builderWarning ? `<div class="card warn pad small">${esc(b.builderWarning)}</div>` : ''}
    </aside>
  </div>
  <div class="selbar" id="savebar" hidden><span class="small">Unsaved changes</span><div class="row"><button class="btn sm" id="discard">Discard</button><button class="btn sm primary" id="save" data-busy="Saving…">Save brief</button></div></div>`;

  const grid = document.getElementById('brief-grid');
  const mq = window.matchMedia('(max-width: 1000px)');
  const fit = () => { grid.style.gridTemplateColumns = mq.matches ? '1fr' : 'minmax(0,1fr) 320px'; };
  fit(); mq.addEventListener('change', fit);

  const bar = document.getElementById('savebar');
  const touch = () => { dirty = true; bar.hidden = false; };

  el.querySelectorAll('[data-k]').forEach((inp) => {
    inp.addEventListener('input', () => {
      const [a, k2] = inp.dataset.k.split('.');
      const val = inp.type === 'number' ? (Number(inp.value) || null) : inp.value;
      if (k2) b[a] = { ...(b[a] || {}), [k2]: val }; else b[a] = val || null;
      touch();
    });
  });
  el.querySelectorAll('#mode button').forEach((btn) => { btn.onclick = () => { el.querySelectorAll('#mode button').forEach((x) => x.classList.toggle('on', x === btn)); b.mode = btn.dataset.m; touch(); }; });
  el.querySelectorAll('[data-cat]').forEach((btn) => { btn.onclick = () => { btn.classList.toggle('on'); b.fundingCategories = [...el.querySelectorAll('[data-cat].on')].map((x) => x.dataset.cat); touch(); }; });
  el.querySelectorAll('[data-s]').forEach((btn) => { btn.onclick = () => { btn.classList.toggle('on'); b.entityScenarios = [...el.querySelectorAll('[data-s].on')].map((x) => x.dataset.s); touch(); }; });
  document.getElementById('profile').onchange = (e) => { profileId = e.target.value; touch(); };

  // Keyword tag input.
  const kw = document.getElementById('kw');
  const drawTags = () => {
    kw.innerHTML = `${(b.keywords || []).map((k, i) => `<span class="chip on">${esc(k)}<button class="x" data-rm="${i}" aria-label="Remove ${esc(k)}">${icon('x')}</button></span>`).join('')}<input id="kw-in" placeholder="Add a keyword">`;
    kw.querySelectorAll('[data-rm]').forEach((x) => { x.onclick = () => { b.keywords.splice(Number(x.dataset.rm), 1); touch(); drawTags(); }; });
    const input = document.getElementById('kw-in');
    input.onkeydown = (e) => {
      if ((e.key === 'Enter' || e.key === ',') && input.value.trim()) {
        e.preventDefault();
        b.keywords = [...new Set([...(b.keywords || []), input.value.trim().replace(/,$/, '')])];
        touch(); drawTags(); document.getElementById('kw-in').focus();
      } else if (e.key === 'Backspace' && !input.value && b.keywords?.length) {
        b.keywords.pop(); touch(); drawTags(); document.getElementById('kw-in').focus();
      }
    };
  };
  drawTags();
  kw.onclick = (e) => { if (e.target === kw) document.getElementById('kw-in').focus(); };

  const save = async () => {
    if (!b.entityScenarios?.length) b.entityScenarios = [b.entityType || 'individual'];
    await api('PATCH', `/api/campaigns/${c.id}`, { brief: b, profileId: profileId || null });
    dirty = false; bar.hidden = true; window.__briefDirty = null;
    await ctx.refreshNav();
  };
  window.__briefDirty = async () => { if (dirty) await save(); };
  document.getElementById('save').onclick = (e) => busy(e.currentTarget, async () => { await save(); toast('Brief saved.'); });
  document.getElementById('discard').onclick = () => ctx.rerender();

  const mk = document.getElementById('mkprof');
  if (mk) mk.onclick = (e) => busy(e.currentTarget, async () => {
    const p = await api('POST', '/api/profiles', { name: b.applicantName || 'New applicant', entityType: b.entityType || null, location: b.location || {} });
    profileId = p.id;
    await save();
    toast('Applicant created and linked. Add facts in the vault.');
    ctx.rerender();
  });
}

// ---------------- Opportunities ----------------
function opportunitiesTab(ctx, el, v, meta) {
  const { campaign: c } = v;
  const key = `filters:${c.id}`;
  const f = { elig: 'eligible_likely', source: 'all', q: '', ...local.get(key, {}) };
  const selected = new Set();

  if (c.status === 'running' && !v.ranked.length) {
    el.innerHTML = `<div class="card pad stack">
      <div class="row">${icon('loader', 'spin')}<h3>Searching Grants.gov, the California Grants Portal and scoring fit…</h3></div>
      <p class="small muted">This usually takes one to three minutes. You can leave this page; the search keeps running.</p>
      ${[1, 2, 3].map(() => '<div class="skeleton" style="height:84px"></div>').join('')}
      ${c.log?.length ? `<div class="log">${esc(c.log.join('\n'))}</div>` : ''}
    </div>`;
    ctx.schedule(ctx.rerender, 2500);
    return;
  }
  if (!v.ranked.length) {
    el.innerHTML = `<div class="card">${emptyState({ ico: 'target', title: c.status === 'draft' ? 'Ready when you are' : 'No open opportunities found', text: c.status === 'draft' ? 'Check the brief, then start the campaign to search for grants.' : 'Try broader keywords in the brief, or add a grant from a funder page.', action: `<div class="row"><a class="btn" href="#/campaign/${c.id}/brief">Review brief</a><button class="btn" id="addurl">${icon('link')}Add from a URL</button></div>` })}</div>${logBlock(c)}`;
    bindAddUrl(ctx, c);
    return;
  }

  const counts = {
    eligible: v.ranked.filter((r) => r.eligibility.status === 'eligible').length,
    likely: v.ranked.filter((r) => r.eligibility.status === 'likely').length,
    not_eligible: v.ranked.filter((r) => r.eligibility.status === 'not_eligible').length,
  };
  const sources = [...new Set(v.ranked.map((r) => r.opportunity.source))];
  const scen = Object.entries(v.scenarios);

  el.innerHTML = `
  ${c.status === 'running' ? `<div class="card tint pad row small" style="margin-bottom:16px">${icon('loader', 'spin')}Searching again. Results update when it finishes.</div>` : ''}
  ${scen.length > 1 ? `<div class="stack sm" style="margin-bottom:8px"><div class="row between"><h3>Applying as</h3><span class="xs muted">From listed eligibility only. Not legal advice.</span></div>
    <div class="scen-grid">${scen.map(([s, x]) => `<button class="scen ${c.scenario === s ? 'on' : ''}" data-scen="${s}"><div class="t">${esc(meta.entityTypes[s] || s)}</div><div class="big">${x.eligible} <span class="small muted" style="font-weight:500">eligible</span></div><div class="xs muted">${money(x.likelyDollars, { short: true })} likely · ${x.likely} to confirm</div></button>`).join('')}</div></div>` : ''}

  <div class="toolbar">
    <div class="search">${icon('search')}<input class="input" id="q" placeholder="Search titles and funders" value="${esc(f.q)}"></div>
    <div class="seg" id="elig">
      <button data-e="eligible_likely">Worth a look<span class="count">${counts.eligible + counts.likely}</span></button>
      <button data-e="eligible">Eligible<span class="count">${counts.eligible}</span></button>
      <button data-e="not_eligible">Not eligible<span class="count">${counts.not_eligible}</span></button>
      <button data-e="all">All<span class="count">${v.ranked.length}</span></button>
    </div>
    ${sources.length > 1 ? `<select class="select" id="src" style="width:auto"><option value="all">All sources</option>${sources.map((s) => `<option value="${s}" ${f.source === s ? 'selected' : ''}>${esc(SOURCE[s] || s)}</option>`).join('')}</select>` : ''}
    <select class="select" id="sort" style="width:auto"><option value="composite" ${c.sortBy !== 'evPerHour' ? 'selected' : ''}>Best match</option><option value="evPerHour" ${c.sortBy === 'evPerHour' ? 'selected' : ''}>Most $ per hour</option></select>
    <button class="btn" id="weights">${icon('sliders')}<span class="hide-sm">Weights</span></button>
    <button class="btn" id="addurl">${icon('link')}<span class="hide-sm">Add URL</span></button>
  </div>
  <div class="stack sm" id="list"></div>
  ${logBlock(c)}
  <div class="selbar" id="selbar" hidden><span class="small"><b id="selcount">0</b> selected</span><div class="row"><button class="btn sm" id="selclear">Clear</button><button class="btn sm primary" id="pursue" data-busy="Setting up…">${icon('edit')}Pursue selected</button></div></div>`;

  const list = document.getElementById('list');
  const draw = () => {
    local.set(key, { elig: f.elig, source: f.source });
    el.querySelectorAll('#elig button').forEach((b) => b.classList.toggle('on', b.dataset.e === f.elig));
    const q = f.q.toLowerCase();
    const rows = v.ranked.filter((r) => {
      const s = r.eligibility.status;
      if (f.elig === 'eligible_likely' && s === 'not_eligible') return false;
      if (f.elig === 'eligible' && s !== 'eligible') return false;
      if (f.elig === 'not_eligible' && s !== 'not_eligible') return false;
      if (f.source !== 'all' && r.opportunity.source !== f.source) return false;
      if (q && !`${r.opportunity.title} ${r.opportunity.funder}`.toLowerCase().includes(q)) return false;
      return true;
    });
    list.innerHTML = rows.length ? rows.map((r) => oppCard(r, selected.has(r.oppId))).join('')
      : `<div class="card">${emptyState({ ico: 'search', title: 'Nothing matches these filters', text: 'Try "All", or clear the search box.' })}</div>`;
    list.querySelectorAll('[data-opp]').forEach((card) => {
      card.onclick = (e) => {
        if (e.target.closest('input, a, button')) return;
        openDetail(ctx, v, card.dataset.opp, meta);
      };
    });
    list.querySelectorAll('input.cb').forEach((cb) => {
      cb.onchange = () => {
        cb.checked ? selected.add(cb.value) : selected.delete(cb.value);
        cb.closest('.opp').classList.toggle('selected', cb.checked);
        syncSel();
      };
    });
  };
  const syncSel = () => {
    document.getElementById('selbar').hidden = selected.size === 0;
    document.getElementById('selcount').textContent = selected.size;
  };
  draw();

  document.getElementById('q').oninput = (e) => { f.q = e.target.value; draw(); };
  el.querySelectorAll('#elig button').forEach((b) => { b.onclick = () => { f.elig = b.dataset.e; draw(); }; });
  const src = document.getElementById('src');
  if (src) src.onchange = () => { f.source = src.value; draw(); };
  document.getElementById('sort').onchange = async (e) => { await api('PATCH', `/api/campaigns/${c.id}`, { sortBy: e.target.value }); ctx.rerender(); };
  el.querySelectorAll('[data-scen]').forEach((b) => { b.onclick = async () => { await api('PATCH', `/api/campaigns/${c.id}`, { scenario: b.dataset.scen }); ctx.rerender(); }; });
  document.getElementById('weights').onclick = () => openWeights(ctx, c, meta);
  bindAddUrl(ctx, c);
  document.getElementById('selclear').onclick = () => { selected.clear(); syncSel(); draw(); };
  document.getElementById('pursue').onclick = (e) => busy(e.currentTarget, async () => {
    const made = await api('POST', `/api/campaigns/${c.id}/select`, { oppIds: [...selected] });
    toast(`${made.length} application${made.length === 1 ? '' : 's'} ready to draft.`);
    await ctx.refreshNav();
    location.hash = made.length === 1 ? `#/app/${made[0].id}` : `#/campaign/${c.id}/applications`;
  });

  if (c.status === 'running') ctx.schedule(ctx.rerender, 4000);
}

function oppCard(r, isSel) {
  const o = r.opportunity;
  const e = ELIG[r.eligibility.status];
  const ai = AI[r.aiPolicy.level];
  const n = daysLeft(o.deadline);
  const urgent = n !== null && n <= 21;
  return `<div class="card opp ${isSel ? 'selected' : ''} ${r.eligibility.status === 'not_eligible' ? 'dim' : ''}" data-opp="${o.id}" tabindex="0">
    <div class="check">${r.applicationId ? `<a href="#/app/${r.applicationId}" class="btn icon sm" title="Open application">${icon('edit')}</a>` : `<input type="checkbox" class="cb" value="${o.id}" aria-label="Select ${esc(o.title)}" ${isSel ? 'checked' : ''} ${r.eligibility.status === 'not_eligible' ? 'disabled' : ''}>`}</div>
    ${ring(r.composite)}
    <div class="body" style="min-width:0">
      <div class="row top between" style="gap:8px"><div class="grow"><div class="opp-title">${esc(o.title)}</div><div class="opp-funder">${esc(o.funder)} · ${esc(SOURCE[o.source] || o.source)}</div></div>
        <div class="row" style="gap:6px"><span class="badge ${e.cls}" title="${esc(r.eligibility.reason)}">${icon(e.ico)}${e.label}</span>${r.aiPolicy.level !== 'allowed' ? `<span class="badge ${ai.cls}" title="${esc(r.aiPolicy.note)}">${icon('shield')}${ai.label}</span>` : ''}${r.applicationId ? `<span class="badge accent">${icon('edit')}Pursuing</span>` : ''}</div></div>
      <div class="metrics">
        <div class="metric"><span class="k">Award</span><span class="v">${awardRange(o)}</span></div>
        <div class="metric"><span class="k">Deadline</span><span class="v" style="${urgent ? 'color:var(--bad)' : ''}">${fmtDate(o.deadline)}${n !== null && n >= 0 ? ` <span class="muted" style="font-weight:500">· ${deadlineText(o.deadline)}</span>` : ''}</span></div>
        <div class="metric"><span class="k">Effort</span><span class="v">~${r.hours} h</span></div>
        <div class="metric"><span class="k">Win odds</span><span class="v">${r.pWin}</span></div>
        <div class="metric"><span class="k">$ per hour</span><span class="v">${r.evPerHour ? money(r.evPerHour) : '–'}</span></div>
      </div>
      <ul class="reasons">${r.reasons.slice(0, 3).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    </div>
  </div>`;
}

function openDetail(ctx, v, oppId, meta) {
  const r = v.ranked.find((x) => x.oppId === oppId);
  const o = r.opportunity;
  const e = ELIG[r.eligibility.status];
  const desc = o.description || '';
  const box = drawer({
    title: esc(o.title),
    sub: `${esc(o.funder)} · ${esc(SOURCE[o.source] || o.source)}${o.number ? ` · ${esc(o.number)}` : ''}`,
    body: `<div class="stack lg">
      <div class="row" style="gap:16px">${ring(r.composite, { lg: true })}<div class="stack sm"><div class="row"><span class="badge ${e.cls}">${icon(e.ico)}${e.label}</span><span class="badge">${r.pWin} win odds</span></div><div class="small muted">${esc(r.eligibility.reason)}</div></div></div>
      <dl class="kv">
        <dt>Award range</dt><dd>${awardRange(o)}</dd>
        <dt>Likely award</dt><dd>${money(r.likelyAward)}</dd>
        <dt>Total funding</dt><dd>${money(o.totalFunding)}${o.expectedAwards ? ` · ${o.expectedAwards} awards` : ''}</dd>
        <dt>Deadline</dt><dd>${fmtDate(o.deadline)} (${deadlineText(o.deadline)})</dd>
        <dt>Effort</dt><dd>About ${r.hours} hours · ${esc(o.format || '')}</dd>
        <dt>Expected value</dt><dd>${money(r.expectedValue)} (${r.evPerHour ? money(r.evPerHour) + ' per hour' : 'not enough data'})</dd>
        ${o.costSharing ? '<dt>Cost sharing</dt><dd>Required</dd>' : ''}
        ${o.geography ? `<dt>Geography</dt><dd>${esc(o.geography)}</dd>` : ''}
      </dl>
      <div class="stack sm"><h3>Why this score</h3>${Object.entries(r.factors).map(([k, val]) => `<div class="factor"><span class="muted">${esc(meta.factors[k])}</span><div class="bar"><i style="width:${val}%"></i></div><b style="text-align:right">${val}</b></div>`).join('')}</div>
      ${Object.keys(r.eligibilityByScenario).length > 1 ? `<div class="stack sm"><h3>Eligibility by entity type</h3><ul class="checklist">${Object.entries(r.eligibilityByScenario).map(([s, x]) => `<li class="${x.status === 'eligible' ? 'ok' : x.status === 'likely' ? 'adv' : 'no'}"><span class="ci">${icon(ELIG[x.status].ico)}</span><div><b>${esc(meta.entityTypes[s] || s)}</b><div class="d">${esc(x.reason)}</div></div></li>`).join('')}</ul></div>` : ''}
      <div class="stack sm"><h3>Funder AI rule</h3>
        <div class="row"><span class="badge ${AI[r.aiPolicy.level].cls}">${icon('shield')}${AI[r.aiPolicy.level].label}</span>
          <select class="select" id="aipol" style="width:auto"><option value="">Automatic</option>${['allowed', 'disclose', 'restricted'].map((l) => `<option value="${l}" ${o.aiPolicyOverride === l ? 'selected' : ''}>Set: ${AI[l].label}</option>`).join('')}</select></div>
        <p class="small muted">${esc(r.aiPolicy.note)}</p></div>
      <div class="stack sm"><h3>About this opportunity</h3><p class="small" style="white-space:pre-wrap" id="desc">${esc(desc.slice(0, 1400))}${desc.length > 1400 ? '…' : ''}</p>${desc.length > 1400 ? '<button class="btn sm ghost" id="more" style="align-self:flex-start">Show all</button>' : ''}
        ${o.eligibilityText ? `<h3 style="margin-top:8px">Who can apply</h3><p class="small" style="white-space:pre-wrap">${esc(o.eligibilityText.slice(0, 1500))}</p>` : ''}</div>
    </div>`,
    foot: `<a class="btn" href="${esc(o.url)}" target="_blank" rel="noopener">${icon('external')}Funder listing</a>
      ${r.applicationId ? `<a class="btn primary" href="#/app/${r.applicationId}">${icon('edit')}Open application</a>` : `<button class="btn primary" id="pursue1" data-busy="Setting up…" ${r.eligibility.status === 'not_eligible' ? 'disabled' : ''}>${icon('edit')}Pursue this grant</button>`}`,
  });
  const more = box.querySelector('#more');
  if (more) more.onclick = () => { box.querySelector('#desc').textContent = desc; more.remove(); };
  box.querySelector('#aipol').onchange = async (ev) => {
    await api('PATCH', `/api/opportunities/${o.id}`, { aiPolicyOverride: ev.target.value || null });
    toast('AI rule updated.'); ctx.rerender();
  };
  const p = box.querySelector('#pursue1');
  if (p) p.onclick = (ev) => busy(ev.currentTarget, async () => {
    const [a] = await api('POST', `/api/campaigns/${v.campaign.id}/select`, { oppIds: [o.id] });
    closeLayer();
    await ctx.refreshNav();
    location.hash = `#/app/${a.id}`;
  });
}

function openWeights(ctx, c, meta) {
  const w = { ...c.weights };
  const box = drawer({
    title: 'Ranking weights',
    sub: 'How much each factor counts toward the score. Eligibility always comes first.',
    body: `<div class="stack">${Object.entries(meta.factors).map(([k, l]) => `<label class="field"><span class="row between"><span>${esc(l)}</span><b id="wv-${k}">${w[k]}</b></span><input type="range" min="0" max="50" value="${w[k]}" data-w="${k}" style="accent-color:var(--accent)"></label>`).join('')}</div>`,
    foot: '<button class="btn" id="reset">Reset</button><button class="btn primary" id="apply" data-busy="Applying…">Apply</button>',
  });
  box.querySelectorAll('[data-w]').forEach((i) => { i.oninput = () => { w[i.dataset.w] = Number(i.value); box.querySelector(`#wv-${i.dataset.w}`).textContent = i.value; }; });
  box.querySelector('#reset').onclick = () => Object.entries(meta.defaultWeights).forEach(([k, val]) => { w[k] = val; box.querySelector(`[data-w=${k}]`).value = val; box.querySelector(`#wv-${k}`).textContent = val; });
  box.querySelector('#apply').onclick = (e) => busy(e.currentTarget, async () => { await api('PATCH', `/api/campaigns/${c.id}`, { weights: w }); closeLayer(); ctx.rerender(); });
}

function bindAddUrl(ctx, c) {
  const btn = document.getElementById('addurl');
  if (!btn) return;
  btn.onclick = () => {
    const box = modal({
      title: 'Add a grant from a web page',
      body: `<div class="stack sm"><label class="field"><span>Funder page URL</span><input class="input" id="u" type="url" placeholder="https://foundation.org/grants/stem-education" autofocus></label>
        <p class="hint">Use this for foundations, corporate programs and local calls that aren't in public databases. Grant Finder reads the page and pulls out the award, deadline and eligibility.</p></div>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="go" data-busy="Reading page…">Add grant</button>',
    });
    const go = box.querySelector('#go');
    box.querySelector('#u').onkeydown = (e) => { if (e.key === 'Enter') go.click(); };
    go.onclick = () => busy(go, async () => {
      const url = box.querySelector('#u').value.trim();
      if (!/^https?:\/\//.test(url)) throw new Error('Paste a full link starting with http:// or https://');
      const o = await api('POST', `/api/campaigns/${c.id}/opportunities`, { url });
      closeLayer(); toast(`Added "${o.title}".`);
      if (location.hash.endsWith('/opportunities')) ctx.rerender(); else location.hash = `#/campaign/${c.id}/opportunities`;
    });
  };
}

function logBlock(c) {
  if (!c.log?.length && !c.errors?.length) return '';
  return `<details class="card" style="margin-top:20px"><summary class="card-head" style="cursor:pointer;border-bottom:0"><span class="row">${icon('info')}<b>Search activity</b>${c.errors?.length ? `<span class="badge warn">${c.errors.length} source issue${c.errors.length === 1 ? '' : 's'}</span>` : ''}</span></summary>
    <div class="card-body stack sm" style="padding-top:0">${c.errors?.length ? `<ul class="issues">${c.errors.map((e) => `<li>${icon('alert')}<span>${esc(e)}</span></li>`).join('')}</ul>` : ''}${c.log?.length ? `<div class="log">${esc(c.log.join('\n'))}</div>` : ''}</div></details>`;
}

// ---------------- Applications ----------------
async function applicationsTab(ctx, el, v) {
  const all = await api('GET', '/api/applications');
  const apps = all.filter((a) => a.campaignId === v.campaign.id);
  if (!apps.length) {
    el.innerHTML = `<div class="card">${emptyState({ ico: 'edit', title: 'No applications yet', text: 'Pick grants on the Opportunities tab and choose "Pursue selected".', action: `<a class="btn primary" href="#/campaign/${v.campaign.id}/opportunities">See opportunities</a>` })}</div>`;
    return;
  }
  el.innerHTML = `<div class="grid auto">${apps.map((a) => {
    const st = APP_STATUS[a.status] || APP_STATUS.selected;
    const pct = a.checklist.total ? Math.round(100 * a.checklist.done / a.checklist.total) : 0;
    const n = daysLeft(a.deadline);
    return `<div class="card pad stack sm">
      <div class="row between"><span class="badge ${st.cls}">${a.status === 'drafting' ? icon('loader', 'spin') : ''}${st.label}</span><button class="btn icon sm ghost" data-del="${a.id}" title="Remove application" aria-label="Remove application">${icon('trash')}</button></div>
      <a href="#/app/${a.id}" style="color:inherit"><h3 style="line-height:1.35">${esc(a.title)}</h3></a>
      <div class="xs muted">${esc(a.funder || '')}</div>
      <div class="row between xs"><span class="muted">Readiness ${a.checklist.done} of ${a.checklist.total}</span><span style="${n !== null && n <= 21 ? 'color:var(--bad);font-weight:600' : ''}">${a.deadline ? `Due ${fmtDate(a.deadline)}` : 'Rolling deadline'}</span></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <a class="btn" href="#/app/${a.id}" style="margin-top:6px">${a.status === 'selected' ? `${icon('wand')}Start drafting` : `${icon('edit')}Open`}</a>
    </div>`;
  }).join('')}</div>`;
  el.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!(await confirmDialog({ title: 'Remove this application?', message: 'The draft text will be deleted. The opportunity stays in the ranking.', confirm: 'Remove', danger: true }))) return;
      await api('DELETE', `/api/applications/${b.dataset.del}`);
      toast('Application removed.'); ctx.rerender();
    };
  });
  if (apps.some((a) => a.status === 'drafting')) ctx.schedule(ctx.rerender, 3000);
}
