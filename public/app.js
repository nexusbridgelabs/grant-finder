// Grant Finder UI: plain JavaScript, no build step.
const $view = document.getElementById('view');
let META = null;
let pollTimer = null;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => (n ? '$' + Math.round(n).toLocaleString('en-US') : '–');
const store = { get: (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

async function api(method, url, body) {
  const res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function toast(msg, ms = 3500) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(t._h); t._h = setTimeout(() => { t.hidden = true; }, ms);
}

async function guard(fn, btn) {
  if (btn) btn.disabled = true;
  try { await fn(); } catch (err) { toast(err.message, 6000); } finally { if (btn) btn.disabled = false; }
}

function confirmer() { return store.get('gf-name', ''); }

// ---------------- Router ----------------
async function route() {
  clearTimeout(pollTimer);
  if (!META) {
    META = await api('GET', '/api/meta');
    document.getElementById('provider').textContent = `Model: ${META.provider}`;
  }
  const [, kind, id] = location.hash.replace(/^#\/?/, '/').split('/');
  try {
    if (kind === 'campaign') return await campaignView(id);
    if (kind === 'app') return await applicationView(id);
    if (kind === 'profiles') return await profilesView();
    if (kind === 'profile') return await profileView(id);
    return await homeView();
  } catch (err) {
    $view.innerHTML = `<div class="panel"><b>Something went wrong.</b><p>${esc(err.message)}</p><a href="#/">Back to campaigns</a></div>`;
  }
}
window.addEventListener('hashchange', route);
route();

// ---------------- Home ----------------
async function homeView() {
  const [campaigns, profiles] = await Promise.all([api('GET', '/api/campaigns'), api('GET', '/api/profiles')]);
  $view.innerHTML = `
    <h1>Campaigns</h1>
    <p class="muted">Describe what you want to fund in one sentence. Grant Finder builds a campaign brief for you to check before any search runs.</p>
    <div class="panel">
      <label for="purpose">What do you want grants for?</label>
      <textarea id="purpose" placeholder="grants to fund a robotics course at a charter school called the Grove in Redlands, CA"></textarea>
      <label for="prof">Applicant (optional, you can link one later)</label>
      <select id="prof"><option value="">None yet</option>${profiles.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
      <div class="row" style="margin-top:12px"><button class="primary" id="build">Build campaign</button>
      ${campaigns.length ? '' : '<button id="seed">Load the Grove and solar test campaigns</button>'}</div>
    </div>
    ${campaigns.length ? `<table><thead><tr><th>Purpose</th><th>Status</th><th class="num">Opportunities</th><th class="num hide-sm">Created</th></tr></thead><tbody>
      ${campaigns.map((c) => `<tr><td><a href="#/campaign/${c.id}">${esc(c.purpose)}</a></td><td>${esc(c.status)}</td><td class="num">${c.opportunityIds.length}</td><td class="num hide-sm">${c.createdAt.slice(0, 10)}</td></tr>`).join('')}
    </tbody></table>` : '<p class="muted">No campaigns yet.</p>'}`;

  document.getElementById('build').onclick = (e) => guard(async () => {
    const purpose = document.getElementById('purpose').value.trim();
    if (!purpose) throw new Error('Type a purpose first.');
    toast('Building the campaign brief…', 60000);
    const c = await api('POST', '/api/campaigns', { purpose, profileId: document.getElementById('prof').value || null });
    location.hash = `#/campaign/${c.id}`;
  }, e.target);
  const seed = document.getElementById('seed');
  if (seed) seed.onclick = (e) => guard(async () => { toast('Setting up test campaigns…', 60000); await api('POST', '/api/seed'); route(); }, e.target);
}

// ---------------- Campaign ----------------
async function campaignView(id) {
  const v = await api('GET', `/api/campaigns/${id}`);
  const { campaign: c, ranked, scenarios, applications, profile } = v;
  const b = c.brief;
  const profiles = await api('GET', '/api/profiles');
  const showAll = store.get('gf-show-ineligible', '0') === '1';
  const visible = ranked.filter((r) => showAll || r.eligibility.status !== 'not_eligible');
  const hidden = ranked.length - visible.length;

  $view.innerHTML = `
    <p class="small"><a href="#/">Campaigns</a></p>
    <h1>${esc(c.purpose)}</h1>
    <p class="muted">Status: <b>${esc(c.status)}</b>${c.lastRunAt ? ` · last run ${c.lastRunAt.slice(0, 16).replace('T', ' ')}` : ''}</p>

    <details class="panel" ${c.status === 'draft' ? 'open' : ''}><summary><b>Campaign brief</b> <span class="muted small">check this before starting</span></summary>
      <div class="grid2">
        <div><label>Applicant name</label><input id="b-name" value="${esc(b.applicantName || '')}"></div>
        <div><label>Entity type</label><select id="b-type"><option value="">Not decided</option>${Object.entries(META.entityTypes).map(([k, l]) => `<option value="${k}" ${b.entityType === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
        <div><label>City</label><input id="b-city" value="${esc(b.location?.city || '')}"></div>
        <div><label>County</label><input id="b-county" value="${esc(b.location?.county || '')}"></div>
        <div><label>State</label><input id="b-state" value="${esc(b.location?.state || '')}"></div>
        <div><label>Amount sought (USD)</label><input id="b-amt" type="number" value="${esc(b.amountSought || '')}"></div>
        <div><label>Mode</label><select id="b-mode"><option value="project" ${b.mode === 'project' ? 'selected' : ''}>Fund a defined project</option><option value="explore" ${b.mode === 'explore' ? 'selected' : ''}>Explore a domain</option></select></div>
        <div><label>Applicant profile (evidence vault)</label><select id="b-prof"><option value="">None</option>${profiles.map((p) => `<option value="${p.id}" ${c.profileId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
      </div>
      <label>Project</label><input id="b-proj" value="${esc(b.project || '')}">
      <label>Beneficiaries</label><input id="b-ben" value="${esc(b.beneficiaries || '')}" placeholder="for example 60 students in grades 9 to 12, 70% low-income">
      <label>Timeline</label><input id="b-time" value="${esc(b.timeline || '')}">
      <label>Search keywords (comma separated)</label><input id="b-kw" value="${esc((b.keywords || []).join(', '))}">
      <label>Grants.gov funding categories (ED education, EN energy, ST science and tech, ENV environment, NR natural resources)</label><input id="b-cat" value="${esc((b.fundingCategories || []).join(', '))}">
      <label>Entity scenarios to compare</label>
      <div class="row">${Object.entries(META.entityTypes).map(([k, l]) => `<label style="margin:0;color:var(--ink)"><input type="checkbox" class="b-scen" value="${k}" style="width:auto" ${b.entityScenarios?.includes(k) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
      ${b.followUpQuestions?.length ? `<h3>Questions to answer</h3><ul>${b.followUpQuestions.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : ''}
      ${b.neededEvidence?.length ? `<h3>Evidence you will need</h3><ul class="small">${b.neededEvidence.map((q) => `<li>${esc(q)}</li>`).join('')}</ul>` : ''}
      ${b.builderWarning ? `<p class="small likely">${esc(b.builderWarning)}</p>` : ''}
      <div class="row" style="margin-top:12px"><button id="save-brief">Save brief</button></div>
    </details>

    <div class="row">
      <button class="primary" id="start" ${c.status === 'running' ? 'disabled' : ''}>${c.status === 'draft' ? 'Start campaign' : c.status === 'running' ? 'Running…' : 'Search again'}</button>
      <input id="url" placeholder="Add a grant from a funder's web page (paste URL)" style="flex:1;min-width:240px"><button id="add-url">Add</button>
    </div>
    ${c.log?.length ? `<details class="panel" ${c.status === 'running' ? 'open' : ''}><summary>Search log</summary><div class="log">${esc(c.log.join('\n'))}</div></details>` : ''}
    ${c.errors?.length ? `<div class="panel small likely"><b>Some sources failed:</b><ul>${c.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>` : ''}

    ${ranked.length ? `
    <h2>What each entity type unlocks</h2>
    <div class="scen">${Object.entries(scenarios).map(([s, x]) => `<button class="scenario ${c.scenario === s ? 'on' : ''}" data-s="${s}"><b>${esc(META.entityTypes[s] || s)}</b><br><span class="small">${x.eligible} eligible, ${x.likely} to confirm · ${money(x.likelyDollars)} likely</span></button>`).join('')}</div>
    <p class="small muted">Rough guide from listed eligibility only; confirm with each funder. Not legal advice.</p>

    <h2>Ranking</h2>
    <details class="panel"><summary>Weights and sorting</summary>
      <div class="weights">${Object.entries(META.factors).map(([k, l]) => `<div><label>${esc(l)}: <b id="wv-${k}">${c.weights[k]}</b></label><input type="range" min="0" max="50" value="${c.weights[k]}" data-w="${k}"></div>`).join('')}</div>
      <label>Sort by</label><select id="sort" style="max-width:320px"><option value="composite" ${c.sortBy !== 'evPerHour' ? 'selected' : ''}>Weighted score</option><option value="evPerHour" ${c.sortBy === 'evPerHour' ? 'selected' : ''}>Expected dollars per hour of work</option></select>
    </details>
    <div class="panel" style="overflow-x:auto">
    <table><thead><tr><th></th><th class="num">Score</th><th>Opportunity</th><th>Eligibility</th><th class="num">Award</th><th class="num">Deadline</th><th class="num hide-sm">Hours</th><th class="hide-sm">Win odds</th><th class="num hide-sm">$/hour</th><th class="hide-sm">AI rule</th></tr></thead><tbody>
    ${visible.map((r) => { const o = r.opportunity; return `<tr>
      <td>${r.applicationId ? `<a href="#/app/${r.applicationId}" title="Open application">✎</a>` : `<input type="checkbox" class="pick" value="${o.id}" style="width:auto" ${r.eligibility.status === 'not_eligible' ? 'disabled' : ''}>`}</td>
      <td class="num score">${r.composite}</td>
      <td><a href="${esc(o.url)}" target="_blank" rel="noopener">${esc(o.title)}</a><div class="small muted">${esc(o.funder)} · ${esc(o.source)}</div><ul class="reasons">${r.reasons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></td>
      <td><span class="badge ${r.eligibility.status}">${r.eligibility.status.replace('_', ' ')}</span><div class="small muted">${esc(r.eligibility.reason)}</div></td>
      <td class="num">${o.awardCeiling ? `${money(o.awardFloor)} to ${money(o.awardCeiling)}` : '–'}</td>
      <td class="num">${esc(o.deadline || 'rolling')}</td>
      <td class="num hide-sm">${r.hours}</td>
      <td class="hide-sm">${r.pWin}</td>
      <td class="num hide-sm">${r.evPerHour ? money(r.evPerHour) : '–'}</td>
      <td class="hide-sm"><span class="badge ${r.aiPolicy.level}" title="${esc(r.aiPolicy.note)}">${r.aiPolicy.level}</span></td>
    </tr>`; }).join('')}
    </tbody></table>
    ${hidden || showAll ? `<p class="small"><a href="#" id="toggle-inel">${showAll ? 'Hide' : `Show ${hidden}`} not-eligible opportunities</a></p>` : ''}
    </div>
    <div class="row"><button class="primary" id="pursue">Pursue selected</button><span class="muted small">Selected grants get an application workspace.</span></div>
    ` : c.status !== 'running' ? '<p class="muted">No opportunities yet. Check the brief, then start the campaign.</p>' : ''}

    ${applications.length ? `<h2>Applications</h2><ul>${applications.map((a) => `<li><a href="#/app/${a.id}">${esc(a.title)}</a> <span class="muted small">${esc(a.status)}</span></li>`).join('')}</ul>` : ''}`;

  const val = (i) => document.getElementById(i).value.trim();
  document.getElementById('save-brief').onclick = (e) => guard(async () => {
    const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
    await api('PATCH', `/api/campaigns/${id}`, {
      profileId: val('b-prof') || null,
      brief: {
        applicantName: val('b-name') || null, entityType: val('b-type') || null,
        location: { city: val('b-city'), county: val('b-county'), state: val('b-state') },
        amountSought: Number(val('b-amt')) || null, mode: val('b-mode'), project: val('b-proj'),
        beneficiaries: val('b-ben') || null, timeline: val('b-time') || null,
        keywords: list(val('b-kw')), fundingCategories: list(val('b-cat')).map((x) => x.toUpperCase()),
        entityScenarios: [...document.querySelectorAll('.b-scen:checked')].map((x) => x.value),
      },
    });
    toast('Brief saved.'); route();
  }, e.target);

  document.getElementById('start').onclick = (e) => guard(async () => { await api('POST', `/api/campaigns/${id}/start`); route(); }, e.target);
  document.getElementById('add-url').onclick = (e) => guard(async () => {
    const url = val('url'); if (!url) throw new Error('Paste a URL first.');
    toast('Reading the page…', 60000);
    await api('POST', `/api/campaigns/${id}/opportunities`, { url }); toast('Added.'); route();
  }, e.target);

  document.querySelectorAll('.scenario').forEach((btn) => { btn.onclick = () => guard(async () => { await api('PATCH', `/api/campaigns/${id}`, { scenario: btn.dataset.s }); route(); }); });
  let wTimer;
  document.querySelectorAll('[data-w]').forEach((inp) => {
    inp.oninput = () => {
      document.getElementById(`wv-${inp.dataset.w}`).textContent = inp.value;
      clearTimeout(wTimer);
      wTimer = setTimeout(() => guard(async () => {
        const weights = Object.fromEntries([...document.querySelectorAll('[data-w]')].map((x) => [x.dataset.w, Number(x.value)]));
        await api('PATCH', `/api/campaigns/${id}`, { weights }); route();
      }), 500);
    };
  });
  const sort = document.getElementById('sort');
  if (sort) sort.onchange = () => guard(async () => { await api('PATCH', `/api/campaigns/${id}`, { sortBy: sort.value }); route(); });
  const tog = document.getElementById('toggle-inel');
  if (tog) tog.onclick = (ev) => { ev.preventDefault(); store.set('gf-show-ineligible', showAll ? '0' : '1'); route(); };
  const pursue = document.getElementById('pursue');
  if (pursue) pursue.onclick = (e) => guard(async () => {
    const oppIds = [...document.querySelectorAll('.pick:checked')].map((x) => x.value);
    if (!oppIds.length) throw new Error('Tick at least one opportunity.');
    const created = await api('POST', `/api/campaigns/${id}/select`, { oppIds });
    toast(`${created.length} application workspace${created.length === 1 ? '' : 's'} created.`); route();
  }, e.target);

  if (c.status === 'running') pollTimer = setTimeout(route, 2500);
}

// ---------------- Profiles (evidence vault) ----------------
async function profilesView() {
  const profiles = await api('GET', '/api/profiles');
  $view.innerHTML = `<h1>Applicants</h1><p class="muted">Each applicant has an evidence vault. Drafts may only use facts you have confirmed.</p>
    <div class="panel row"><input id="pname" placeholder="Applicant name" style="flex:1"><select id="ptype" style="max-width:280px"><option value="">Entity type</option>${Object.entries(META.entityTypes).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select><button class="primary" id="padd">Add applicant</button></div>
    <ul>${profiles.map((p) => `<li><a href="#/profile/${p.id}">${esc(p.name)}</a> <span class="muted small">${p.facts.filter((f) => f.confirmed).length} of ${p.facts.length} facts confirmed · ${p.samples.length} writing samples</span></li>`).join('')}</ul>`;
  document.getElementById('padd').onclick = (e) => guard(async () => {
    const name = document.getElementById('pname').value.trim(); if (!name) throw new Error('Name required.');
    const p = await api('POST', '/api/profiles', { name, entityType: document.getElementById('ptype').value || null });
    location.hash = `#/profile/${p.id}`;
  }, e.target);
}

async function profileView(id) {
  const p = await api('GET', `/api/profiles/${id}`);
  $view.innerHTML = `<p class="small"><a href="#/profiles">Applicants</a></p><h1>${esc(p.name)}</h1>
    <div class="panel row tint"><span>Confirming facts as</span><input id="me" value="${esc(confirmer())}" placeholder="Your name" style="max-width:240px"><span class="small muted">Your name is recorded on each fact you confirm.</span></div>
    <h2>Facts</h2>
    <div class="panel" style="overflow-x:auto"><table><thead><tr><th>Fact</th><th>Value</th><th>Source</th><th>Status</th><th></th></tr></thead><tbody>
    ${p.facts.map((f) => `<tr><td>${esc(f.label)}</td><td><textarea class="fv" data-id="${f.id}" style="min-height:38px">${esc(f.value)}</textarea></td><td class="small muted">${esc(f.source)}</td>
      <td>${f.confirmed ? `<span class="badge eligible">confirmed</span><div class="small muted">${esc(f.confirmedBy)}, ${f.confirmedAt.slice(0, 10)}</div>` : `<button class="conf" data-id="${f.id}">Confirm</button>`}</td>
      <td><button class="fdel" data-id="${f.id}" title="Delete">✕</button></td></tr>`).join('')}
    </tbody></table>
    <div class="row" style="margin-top:10px"><input id="fl" placeholder="Fact, e.g. Students served" style="max-width:260px"><input id="fv" placeholder="Value, e.g. 112 students in grades 9 to 12" style="flex:1"><button id="fadd">Add fact</button></div>
    <p class="small muted">Editing a value removes its confirmation. Add numbers here (enrollment, budget lines, outcomes) so drafts can use them.</p></div>

    <h2>Writing samples</h2><p class="muted small">Paste 3 to 5 things you wrote yourself (emails, newsletters, past proposals). The voice pass matches them.</p>
    ${p.samples.map((s) => `<div class="panel"><div class="row"><b style="flex:1">${esc(s.title)}</b><button class="sdel" data-id="${s.id}">Remove</button></div><p class="small">${esc(s.text.slice(0, 400))}${s.text.length > 400 ? '…' : ''}</p></div>`).join('')}
    <div class="panel"><input id="st" placeholder="Title"><textarea id="sx" placeholder="Paste your writing here"></textarea><div class="row" style="margin-top:8px"><button id="sadd">Add sample</button></div></div>

    <h2>Reusable answers</h2>
    ${p.library.map((a) => `<div class="panel"><b>${esc(a.question)}</b><p class="small">${esc(a.answer)}</p></div>`).join('') || '<p class="muted small">None yet.</p>'}
    <div class="panel"><input id="lq" placeholder="Question, e.g. Mission statement"><textarea id="la" placeholder="Approved answer"></textarea><div class="row" style="margin-top:8px"><button id="ladd">Add answer</button></div></div>`;

  const me = document.getElementById('me');
  me.onchange = () => store.set('gf-name', me.value.trim());
  document.getElementById('fadd').onclick = (e) => guard(async () => {
    const label = document.getElementById('fl').value.trim(), value = document.getElementById('fv').value.trim();
    if (!label || !value) throw new Error('Fill in both the fact and its value.');
    await api('POST', `/api/profiles/${id}/facts`, { label, value }); route();
  }, e.target);
  document.querySelectorAll('.conf').forEach((b) => { b.onclick = (e) => guard(async () => {
    const name = me.value.trim(); if (!name) throw new Error('Type your name above first.'); store.set('gf-name', name);
    await api('POST', `/api/profiles/${id}/facts/${b.dataset.id}/confirm`, { confirmedBy: name }); route();
  }, e.target); });
  document.querySelectorAll('.fv').forEach((t) => { t.onchange = () => guard(async () => { await api('PATCH', `/api/profiles/${id}/facts/${t.dataset.id}`, { value: t.value }); route(); }); });
  document.querySelectorAll('.fdel').forEach((b) => { b.onclick = () => guard(async () => { await api('DELETE', `/api/profiles/${id}/facts/${b.dataset.id}`); route(); }); });
  document.querySelectorAll('.sdel').forEach((b) => { b.onclick = () => guard(async () => { await api('DELETE', `/api/profiles/${id}/samples/${b.dataset.id}`); route(); }); });
  document.getElementById('sadd').onclick = (e) => guard(async () => {
    const text = document.getElementById('sx').value.trim(); if (!text) throw new Error('Paste a sample first.');
    await api('POST', `/api/profiles/${id}/samples`, { title: document.getElementById('st').value.trim(), text }); route();
  }, e.target);
  document.getElementById('ladd').onclick = (e) => guard(async () => {
    const question = document.getElementById('lq').value.trim(), answer = document.getElementById('la').value.trim();
    if (!question || !answer) throw new Error('Fill in both.');
    await api('POST', `/api/profiles/${id}/library`, { question, answer }); route();
  }, e.target);
}

// ---------------- Application ----------------
async function applicationView(id) {
  const v = await api('GET', `/api/applications/${id}`);
  const { application: a, opportunity: o, campaign, aiPolicy, checklist, profile } = v;
  const drafted = a.sections.some((s) => s.text);
  $view.innerHTML = `
    <p class="small"><a href="#/campaign/${campaign.id}">${esc(campaign.purpose)}</a></p>
    <h1>${esc(o.title)}</h1>
    <p class="muted">${esc(o.funder)} · deadline ${esc(o.deadline || 'not listed')} · <a href="${esc(o.url)}" target="_blank" rel="noopener">funder listing</a> · status <b>${esc(a.status)}</b></p>

    <div class="panel ${aiPolicy.level === 'allowed' ? '' : 'tint'}">
      <div class="row"><b>Funder AI rule:</b> <span class="badge ${aiPolicy.level}">${aiPolicy.level}</span>
      <select id="ai" style="max-width:220px"><option value="">Automatic</option>${['allowed', 'disclose', 'restricted'].map((l) => `<option ${o.aiPolicyOverride === l ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <p class="small">${esc(aiPolicy.note)}</p>
      ${aiPolicy.level === 'restricted' ? '<p class="small"><b>Assist-only mode:</b> you write the narrative; Grant Finder checks limits, style and facts.</p>' : ''}
    </div>

    ${!profile ? '<div class="panel likely">Link an applicant profile to this campaign (in the campaign brief) before drafting: drafts only use facts from the vault.</div>' : ''}
    <div class="row">
      <button class="primary" id="draft" ${a.status === 'drafting' || !profile ? 'disabled' : ''}>${a.status === 'drafting' ? 'Drafting…' : aiPolicy.level === 'restricted' ? 'Set up sections' : drafted ? 'Draft again' : 'Draft application'}</button>
      ${profile ? `<a href="#/profile/${profile.id}">Open evidence vault (${profile.facts.filter((f) => f.confirmed).length} confirmed facts, ${profile.samples.length} samples)</a>` : ''}
    </div>
    ${a.status === 'error' ? `<p class="bad">${esc(a.error)}</p>` : ''}

    <h2>Sections</h2>
    ${a.sections.map((s, i) => `<div class="panel">
      <div class="row"><b style="flex:1">${esc(s.heading)}</b><span class="small muted" id="wc-${i}"></span></div>
      ${s.guidance ? `<p class="small muted">${esc(s.guidance)}</p>` : `<p class="small muted">${esc(s.prompt || '')}</p>`}
      <textarea class="sec" data-h="${esc(s.heading)}" data-i="${i}" data-limit="${s.limitWords || ''}" style="min-height:160px">${esc(s.text)}</textarea>
      <div class="row" style="margin-top:6px"><button class="pol" data-h="${esc(s.heading)}">Check and polish</button><span class="small muted">Runs the style lint${aiPolicy.level === 'restricted' ? '' : ', voice match'} and fact check.</span></div>
      ${s.issues?.length ? `<ul class="issues">${s.issues.map((x) => `<li class="${x.fixed ? 'fixed' : 'open'}">${x.fixed ? 'Fixed: ' : ''}${esc(x.detail)}</li>`).join('')}</ul>` : ''}
    </div>`).join('')}
    <div class="row"><button id="save">Save edits</button></div>

    ${aiPolicy.level !== 'allowed' || a.disclosure ? `<h2>AI-use disclosure</h2><p class="small muted">Make sure this matches how the application was actually written.</p><textarea id="disc">${esc(a.disclosure || '')}</textarea><div class="row" style="margin-top:6px"><button id="save-disc">Save disclosure</button></div>` : ''}

    <h2>Review checklist</h2>
    <div class="panel"><p><b>${checklist.ready ? 'Ready to submit.' : 'Not ready yet.'}</b></p>
      <ul class="check">${checklist.items.map((i) => `<li class="${i.ok ? 'ok' : 'no'}">${esc(i.label)}${i.blocking ? '' : ' <span class="muted small">(advisory)</span>'}${i.detail ? `<div class="small muted">${esc(i.detail)}</div>` : ''}</li>`).join('')}</ul>
      <label><input type="checkbox" id="styled" style="width:auto" ${a.styleReviewed ? 'checked' : ''}> I have read the open style flags</label>
      <div class="row" style="margin-top:10px"><input id="appr" placeholder="Approver's name" value="${esc(a.approvedBy || confirmer())}" style="max-width:260px"><button id="approve">Approve</button></div>
    </div>

    <h2>Ready-to-submit package</h2>
    <div class="panel"><div class="row"><button class="primary" id="export">Build package</button><span class="small muted">You submit it through the funder's own system.</span></div>
    ${a.exportDir ? `<p class="small">Saved to <code>${esc(a.exportDir)}</code></p><ul>${['application.html', 'application.md', 'portal-fields.txt', 'review-checklist.md', 'sources.md'].map((f) => `<li><a href="/api/applications/${id}/export/${f}" target="_blank">${f}</a></li>`).join('')}</ul>` : ''}</div>`;

  const sectionsPayload = () => [...document.querySelectorAll('.sec')].map((t) => ({ heading: t.dataset.h, text: t.value }));
  const wc = () => document.querySelectorAll('.sec').forEach((t) => {
    const n = t.value.replace(/\[\[GAP:[^\]]*\]\]/g, '').split(/\s+/).filter(Boolean).length;
    const lim = Number(t.dataset.limit);
    const el = document.getElementById(`wc-${t.dataset.i}`);
    el.textContent = lim ? `${n} of ${lim} words` : `${n} words`;
    el.className = `small ${lim && n > lim ? 'not_eligible' : 'muted'}`;
  });
  wc(); document.querySelectorAll('.sec').forEach((t) => { t.oninput = wc; });

  document.getElementById('ai').onchange = (e) => guard(async () => { await api('PATCH', `/api/opportunities/${o.id}`, { aiPolicyOverride: e.target.value || null }); route(); });
  document.getElementById('draft').onclick = (e) => guard(async () => { await api('POST', `/api/applications/${id}/draft`); route(); }, e.target);
  document.getElementById('save').onclick = (e) => guard(async () => { await api('PATCH', `/api/applications/${id}`, { sections: sectionsPayload() }); toast('Saved. Any earlier approval was cleared.'); route(); }, e.target);
  document.querySelectorAll('.pol').forEach((b) => { b.onclick = (e) => guard(async () => {
    await api('PATCH', `/api/applications/${id}`, { sections: sectionsPayload() });
    toast('Checking…', 60000);
    await api('POST', `/api/applications/${id}/polish`, { heading: b.dataset.h }); toast('Done.'); route();
  }, e.target); });
  const sd = document.getElementById('save-disc');
  if (sd) sd.onclick = (e) => guard(async () => { await api('PATCH', `/api/applications/${id}`, { disclosure: document.getElementById('disc').value }); route(); }, e.target);
  document.getElementById('styled').onchange = (e) => guard(async () => { await api('PATCH', `/api/applications/${id}`, { styleReviewed: e.target.checked }); route(); });
  document.getElementById('approve').onclick = (e) => guard(async () => {
    const name = document.getElementById('appr').value.trim(); if (!name) throw new Error('Type the approver\'s name.');
    await api('PATCH', `/api/applications/${id}`, { sections: sectionsPayload() });
    const r = await api('POST', `/api/applications/${id}/approve`, { name });
    toast(r.checklist.ready ? 'Approved and ready.' : 'Approved, but some checklist items are still open.'); route();
  }, e.target);
  document.getElementById('export').onclick = (e) => guard(async () => {
    const r = await api('POST', `/api/applications/${id}/export`);
    toast(r.ready ? 'Package built.' : 'Package built, but the checklist is not complete yet.'); route();
  }, e.target);

  if (a.status === 'drafting') pollTimer = setTimeout(route, 3000);
}
