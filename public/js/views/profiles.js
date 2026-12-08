import { api, esc, icon, busy, toast, modal, closeLayer, confirmDialog, emptyState, askName, local, autoGrow, ago } from '../lib.js';

const SUGGESTED = [
  'Legal name', 'EIN', 'UEI (SAM.gov)', 'Mailing address', 'Mission statement', 'Year founded', 'Students or people served',
  'Share low-income', 'Project budget total', 'Budget line items', 'Project timeline', 'Key staff', 'Partners', 'Outcomes and how they are measured',
];

export async function renderProfiles(ctx) {
  const { page, meta } = ctx;
  const profiles = await api('GET', '/api/profiles');
  page.innerHTML = `
  <div class="page-head"><div><h1>Applicants</h1><div class="sub">Each applicant has an evidence vault: confirmed facts, writing samples and approved answers. Drafts use nothing else.</div></div>
    <button class="btn primary" id="new">${icon('plus')}New applicant</button></div>
  ${profiles.length ? `<div class="grid auto">${profiles.map((p) => {
    const conf = p.facts.filter((f) => f.confirmed).length;
    const pct = p.facts.length ? Math.round(100 * conf / p.facts.length) : 0;
    return `<a class="card pad link stack sm" href="#/profile/${p.id}">
      <div class="row between"><h3>${esc(p.name)}</h3>${p.entityType ? `<span class="badge">${esc(meta.entityTypes[p.entityType] || p.entityType)}</span>` : ''}</div>
      <div class="xs muted">${esc([p.location?.city, p.location?.state].filter(Boolean).join(', '))}</div>
      <div class="row between xs"><span class="muted">${conf} of ${p.facts.length} facts confirmed</span><span class="muted">${p.samples.length} samples · ${p.library.length} answers</span></div>
      <div class="bar ${pct < 50 ? 'warn' : ''}"><i style="width:${pct}%"></i></div>
    </a>`;
  }).join('')}</div>` : `<div class="card">${emptyState({ ico: 'vault', title: 'No applicants yet', text: 'Create one here, or from a campaign brief.' })}</div>`}`;
  document.getElementById('new').onclick = () => newProfileModal(meta);
}

function newProfileModal(meta) {
  const box = modal({
    title: 'New applicant',
    body: `<div class="stack"><label class="field"><span>Name</span><input class="input" id="pn" autofocus placeholder="For example: The Grove"></label>
      <label class="field"><span>Entity type</span><select class="select" id="pt"><option value="">Not decided yet</option>${Object.entries(meta.entityTypes).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label></div>`,
    foot: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="ok" data-busy="Creating…">Create</button>',
  });
  box.querySelector('#ok').onclick = (e) => busy(e.currentTarget, async () => {
    const name = box.querySelector('#pn').value.trim();
    if (!name) throw new Error('Give the applicant a name.');
    const p = await api('POST', '/api/profiles', { name, entityType: box.querySelector('#pt').value || null });
    closeLayer();
    location.hash = `#/profile/${p.id}`;
  });
}

export async function renderProfile(ctx, id, tab) {
  const { page, meta } = ctx;
  const p = await api('GET', `/api/profiles/${id}`);
  const conf = p.facts.filter((f) => f.confirmed).length;
  page.innerHTML = `
  <div class="page-head">
    <div class="grow"><div class="crumb"><a href="#/profiles">Applicants</a>${icon('chevron')}<span>Evidence vault</span></div>
      <h1>${esc(p.name)}</h1>
      <div class="sub">${p.entityType ? `<span class="badge">${esc(meta.entityTypes[p.entityType] || p.entityType)}</span>` : ''}<span class="small">${conf} of ${p.facts.length} facts confirmed</span>
        <span class="small">· Confirming as <a href="#" id="who">${esc(local.get('name', '') || 'set your name')}</a></span></div></div>
    <div class="row"><button class="btn icon ghost" id="edit" title="Edit applicant" aria-label="Edit applicant">${icon('edit')}</button><button class="btn icon ghost" id="del" title="Delete applicant" aria-label="Delete applicant">${icon('trash')}</button></div>
  </div>
  <nav class="tabs">
    <a href="#/profile/${id}/facts" class="${tab === 'facts' ? 'on' : ''}">${icon('vault')}Facts<span class="count">${p.facts.length}</span></a>
    <a href="#/profile/${id}/samples" class="${tab === 'samples' ? 'on' : ''}">${icon('quote')}Writing samples<span class="count">${p.samples.length}</span></a>
    <a href="#/profile/${id}/answers" class="${tab === 'answers' ? 'on' : ''}">${icon('doc')}Saved answers<span class="count">${p.library.length}</span></a>
  </nav>
  <div id="tab"></div>`;

  document.getElementById('who').onclick = async (e) => { e.preventDefault(); local.set('name', ''); await askName(); ctx.rerender(); };
  document.getElementById('del').onclick = async () => {
    if (!(await confirmDialog({ title: `Delete ${esc(p.name)}?`, message: 'All facts, samples and saved answers for this applicant will be deleted. Campaigns using it are unlinked.', confirm: 'Delete applicant', danger: true }))) return;
    await api('DELETE', `/api/profiles/${id}`); toast('Applicant deleted.'); location.hash = '#/profiles';
  };
  document.getElementById('edit').onclick = () => {
    const box = modal({
      title: 'Edit applicant',
      body: `<div class="stack"><label class="field"><span>Name</span><input class="input" id="pn" value="${esc(p.name)}"></label>
        <label class="field"><span>Entity type</span><select class="select" id="pt"><option value="">Not decided yet</option>${Object.entries(meta.entityTypes).map(([k, l]) => `<option value="${k}" ${p.entityType === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label></div>`,
      foot: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="ok">Save</button>',
    });
    box.querySelector('#ok').onclick = (e) => busy(e.currentTarget, async () => {
      await api('PATCH', `/api/profiles/${id}`, { name: box.querySelector('#pn').value, entityType: box.querySelector('#pt').value });
      closeLayer(); ctx.rerender();
    });
  };

  const el = document.getElementById('tab');
  if (tab === 'samples') return samplesTab(ctx, el, p);
  if (tab === 'answers') return answersTab(ctx, el, p);
  return factsTab(ctx, el, p);
}

function factsTab(ctx, el, p) {
  const unconfirmed = p.facts.filter((f) => !f.confirmed);
  const missing = SUGGESTED.filter((s) => !p.facts.some((f) => f.label.toLowerCase() === s.toLowerCase()));
  el.innerHTML = `
  <div class="stack">
    ${unconfirmed.length ? `<div class="card warn pad row" style="gap:12px">${icon('info')}<span class="grow small"><b>${unconfirmed.length} fact${unconfirmed.length === 1 ? '' : 's'} not confirmed.</b> Drafts skip unconfirmed facts. Check each value, then confirm.</span><button class="btn sm" id="confall" data-busy="Confirming…">Confirm all</button></div>` : ''}
    <div class="card">
      <div class="card-head"><h3>Facts</h3><span class="xs muted">Editing a value clears its confirmation</span></div>
      ${p.facts.length ? `<div>${p.facts.map((f) => `
        <div class="fact" data-id="${f.id}">
          <div class="lbl">${esc(f.label)}</div>
          <div class="val"><textarea class="textarea auto" rows="1" style="min-height:38px" data-v="${f.id}">${esc(f.value)}</textarea>
            <div class="meta">${f.confirmed ? `${icon('check')} Confirmed by ${esc(f.confirmedBy)} · ${ago(f.confirmedAt)}` : `Source: ${esc(f.source)}`}</div></div>
          <div class="row" style="gap:4px;padding-top:2px">${f.confirmed ? '<span class="badge good">' + icon('check') + 'Confirmed</span>' : `<button class="btn sm" data-conf="${f.id}">${icon('check')}Confirm</button>`}
            <button class="btn icon sm ghost" data-del="${f.id}" aria-label="Delete fact">${icon('trash')}</button></div>
        </div>`).join('')}</div>` : emptyState({ ico: 'vault', title: 'No facts yet', text: 'Add the numbers and details funders ask for: enrollment, budget, outcomes, partners.' })}
    </div>
    <div class="card"><div class="card-head"><h3>Add a fact</h3></div><div class="card-body stack">
      <div class="grid" style="grid-template-columns:minmax(0,1fr) minmax(0,2fr) auto;align-items:end" id="addgrid">
        <label class="field"><span>Fact</span><input class="input" id="fl" list="sugg" placeholder="Students served"></label>
        <label class="field"><span>Value</span><input class="input" id="fv" placeholder="112 students in grades 9 to 12"></label>
        <button class="btn primary" id="fadd" style="height:38px">${icon('plus')}Add</button>
      </div>
      <datalist id="sugg">${SUGGESTED.map((s) => `<option value="${esc(s)}">`).join('')}</datalist>
      ${missing.length ? `<div class="stack sm"><span class="label">Often asked for</span><div class="chips">${missing.slice(0, 10).map((s) => `<button class="chip" data-sugg="${esc(s)}">${icon('plus')}${esc(s)}</button>`).join('')}</div></div>` : ''}
    </div></div>
  </div>`;

  const grid = document.getElementById('addgrid');
  const mq = window.matchMedia('(max-width: 640px)');
  const fit = () => { grid.style.gridTemplateColumns = mq.matches ? '1fr' : 'minmax(0,1fr) minmax(0,2fr) auto'; };
  fit(); mq.addEventListener('change', fit);

  el.querySelectorAll('textarea.auto').forEach(autoGrow);
  el.querySelectorAll('[data-v]').forEach((t) => {
    const orig = t.value;
    t.onchange = () => busy(null, async () => {
      if (t.value.trim() === orig) return;
      await api('PATCH', `/api/profiles/${p.id}/facts/${t.dataset.v}`, { value: t.value.trim() });
      toast('Fact updated. Confirm it again when it is right.'); ctx.rerender();
    });
  });
  el.querySelectorAll('[data-conf]').forEach((b) => {
    b.onclick = (e) => busy(e.currentTarget, async () => {
      const name = await askName(); if (!name) return;
      await api('POST', `/api/profiles/${p.id}/facts/${b.dataset.conf}/confirm`, { confirmedBy: name }); ctx.rerender();
    });
  });
  const all = document.getElementById('confall');
  if (all) all.onclick = (e) => busy(e.currentTarget, async () => {
    const name = await askName(); if (!name) return;
    for (const f of unconfirmed) await api('POST', `/api/profiles/${p.id}/facts/${f.id}/confirm`, { confirmedBy: name });
    toast(`${unconfirmed.length} facts confirmed by ${name}.`); ctx.rerender();
  });
  el.querySelectorAll('[data-del]').forEach((b) => {
    b.onclick = async () => {
      if (!(await confirmDialog({ title: 'Delete this fact?', message: 'Drafts that cite it will show it as unsupported.', confirm: 'Delete', danger: true }))) return;
      await api('DELETE', `/api/profiles/${p.id}/facts/${b.dataset.del}`); ctx.rerender();
    };
  });
  el.querySelectorAll('[data-sugg]').forEach((b) => { b.onclick = () => { document.getElementById('fl').value = b.dataset.sugg; document.getElementById('fv').focus(); }; });
  const add = () => busy(document.getElementById('fadd'), async () => {
    const label = document.getElementById('fl').value.trim(), value = document.getElementById('fv').value.trim();
    if (!label || !value) throw new Error('Fill in both the fact and its value.');
    await api('POST', `/api/profiles/${p.id}/facts`, { label, value }); ctx.rerender();
  });
  document.getElementById('fadd').onclick = add;
  document.getElementById('fv').onkeydown = (e) => { if (e.key === 'Enter') add(); };
}

function samplesTab(ctx, el, p) {
  el.innerHTML = `<div class="stack">
    <div class="card tint pad small row top" style="gap:12px">${icon('quote')}<span>Paste three to five things you wrote yourself: emails, newsletters, past proposals. The voice pass matches your sentence length, word choice and tone, so drafts sound like you.</span></div>
    ${p.samples.map((s) => `<div class="card"><div class="card-head"><h3>${esc(s.title)}</h3><button class="btn icon sm ghost" data-del="${s.id}" aria-label="Remove sample">${icon('trash')}</button></div>
      <div class="card-body small" style="white-space:pre-wrap;max-height:220px;overflow:auto">${esc(s.text)}</div></div>`).join('')}
    <div class="card"><div class="card-head"><h3>Add a sample</h3></div><div class="card-body stack">
      <label class="field"><span>Title</span><input class="input" id="st" placeholder="For example: Spring newsletter"></label>
      <label class="field"><span>Your writing</span><textarea class="textarea" id="sx" style="min-height:160px" placeholder="Paste text you wrote yourself"></textarea></label>
      <div><button class="btn primary" id="sadd">${icon('plus')}Add sample</button></div>
    </div></div></div>`;
  el.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { await api('DELETE', `/api/profiles/${p.id}/samples/${b.dataset.del}`); ctx.rerender(); }; });
  document.getElementById('sadd').onclick = (e) => busy(e.currentTarget, async () => {
    const text = document.getElementById('sx').value.trim();
    if (text.split(/\s+/).length < 30) throw new Error('Paste at least a paragraph (30 words or more).');
    await api('POST', `/api/profiles/${p.id}/samples`, { title: document.getElementById('st').value.trim(), text }); toast('Sample added.'); ctx.rerender();
  });
}

function answersTab(ctx, el, p) {
  el.innerHTML = `<div class="stack">
    <p class="small muted">Answers you've approved before. Drafts reuse them where a funder asks the same question.</p>
    ${p.library.map((a) => `<div class="card"><div class="card-head"><h3>${esc(a.question)}</h3></div><div class="card-body small" style="white-space:pre-wrap">${esc(a.answer)}</div></div>`).join('') || `<div class="card">${emptyState({ ico: 'doc', title: 'No saved answers yet', text: 'Add your mission statement, organization history or evaluation approach once and reuse it.' })}</div>`}
    <div class="card"><div class="card-head"><h3>Add an answer</h3></div><div class="card-body stack">
      <label class="field"><span>Question</span><input class="input" id="lq" placeholder="Mission statement"></label>
      <label class="field"><span>Approved answer</span><textarea class="textarea" id="la"></textarea></label>
      <div><button class="btn primary" id="ladd">${icon('plus')}Save answer</button></div>
    </div></div></div>`;
  document.getElementById('ladd').onclick = (e) => busy(e.currentTarget, async () => {
    const question = document.getElementById('lq').value.trim(), answer = document.getElementById('la').value.trim();
    if (!question || !answer) throw new Error('Fill in both the question and the answer.');
    await api('POST', `/api/profiles/${p.id}/library`, { question, answer }); toast('Answer saved.'); ctx.rerender();
  });
}
